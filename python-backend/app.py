"""
SmombieAlert — Python 백엔드.

데이터 융합 파이프라인:
  1. 로컬 CSV (`서울_횡단보도_WGS84변환.csv`) → 횡단보도 위치/속성
  2. 서울시 실시간 API 두 종 → 교차로 위치 + 보행 신호 상태/잔여시간
  3. 공간 조인: CSV 횡단보도의 가장 가까운 교차로(임계값 내)에 신호 데이터를 매핑
     - 신호 데이터가 없는 횡단보도는 제거하지 않고 `signal=None` 으로 유지
  4. Haversine 거리 계산 → 반경 500m 필터 + 거리 오름차순 정렬

CSV 컬럼 (관리번호는 교차로 ID와 별개의 키이므로 ID 기반 inner join 불가):
  순번, 자치구, 관리번호, 횡단보도종류, 위도, 경도, 도로구분, 신호여부, 위험등급
"""

from __future__ import annotations

import csv
import logging
import math
import os
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import requests
from flask import Flask, jsonify, render_template, request

# ────────────────────────────────────────────────────────────────────────────
# Config
# ────────────────────────────────────────────────────────────────────────────

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / "data" / "crosswalks.csv"

SEOUL_API_KEY = os.environ.get(
    "SEOUL_API_KEY", "8408a984-5a57-40a2-9193-38c8873c040d"
)
INTERSECTIONS_URL = (
    "https://t-data.seoul.go.kr/apig/apiman-gateway/tapi/"
    f"v2xCrossroadMapInformation/1.0?apikey={SEOUL_API_KEY}"
)
SIGNALS_URL = (
    "https://t-data.seoul.go.kr/apig/apiman-gateway/tapi/"
    f"v2xSignalPhaseTimingFusionInformation/1.0?apikey={SEOUL_API_KEY}"
)

INTERSECTION_TTL = 3600.0  # 교차로 위치는 자주 변하지 않음
SIGNAL_TTL = 2.0            # 보행 신호는 실시간 갱신
SPATIAL_JOIN_THRESHOLD_M = 80.0  # 횡단보도 ↔ 교차로 매칭 반경
DEFAULT_RADIUS_M = 500.0
KAKAO_APPKEY = os.environ.get("KAKAO_APPKEY", "f24b3e12e3246e647e222f62c534115a")

# ────────────────────────────────────────────────────────────────────────────
# Spatial helpers
# ────────────────────────────────────────────────────────────────────────────


def haversine(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """두 좌표 간 거리(m)."""
    r = 6_371_000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = math.sin(dlat / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ────────────────────────────────────────────────────────────────────────────
# CSV 로드
# ────────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Crosswalk:
    id: str               # 관리번호
    gu: str               # 자치구
    kind: str             # 횡단보도종류
    lat: float
    lng: float
    road: str             # 도로구분
    signaled: bool        # 신호여부 ("신호있음" / "비신호")
    risk: str             # 위험등급 ("위험" / "주의" / "낮음" 등)
    name: str             # 사람이 읽을 라벨 (gu + 관리번호 일부)


def _parse_bool_signal(v: str) -> bool:
    return "신호" in v and "비신호" not in v


def _load_crosswalks(path: Path) -> list[Crosswalk]:
    rows: list[Crosswalk] = []
    if not path.exists():
        logging.warning("CSV not found: %s", path)
        return rows
    with path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for r in reader:
            try:
                lat = float(r["위도"])
                lng = float(r["경도"])
            except (KeyError, TypeError, ValueError):
                continue
            if not (33 < lat < 39 and 124 < lng < 132):
                continue
            mid = (r.get("관리번호") or "").strip()
            gu = (r.get("자치구") or "").strip()
            kind = (r.get("횡단보도종류") or "").strip()
            signaled = _parse_bool_signal(r.get("신호여부") or "")
            risk = (r.get("위험등급") or "").strip()
            label = f"{gu} {kind}".strip() if gu or kind else mid
            rows.append(
                Crosswalk(
                    id=mid,
                    gu=gu,
                    kind=kind,
                    lat=lat,
                    lng=lng,
                    road=(r.get("도로구분") or "").strip(),
                    signaled=signaled,
                    risk=risk,
                    name=label,
                )
            )
    return rows


# ────────────────────────────────────────────────────────────────────────────
# Seoul API (TTL 캐시 + 유연한 파서)
# ────────────────────────────────────────────────────────────────────────────


@dataclass
class _Cache:
    value: Any = None
    ts: float = 0.0
    lock: threading.Lock = field(default_factory=threading.Lock)


_intersection_cache = _Cache()
_signal_cache = _Cache()


def _pick(record: dict, *keys: str) -> Any:
    for k in keys:
        if k in record and record[k] not in (None, ""):
            return record[k]
    return None


def _to_float(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _walk_records(data: Any) -> Iterable[dict]:
    """`itstId` 같은 키를 가진 모든 dict 를 트리 탐색으로 수집."""
    stack: list[Any] = [data]
    seen: set[int] = set()
    while stack:
        v = stack.pop()
        if not isinstance(v, (dict, list)):
            continue
        if id(v) in seen:
            continue
        seen.add(id(v))
        if isinstance(v, list):
            stack.extend(v)
            continue
        if any(k in v for k in ("itstId", "ITST_ID", "itst_id")):
            yield v
        stack.extend(v.values())


# 보행 신호 StatNm → 화면 phase
_STAT_TO_PHASE = {
    "protected-movement-allowed": "green",
    "permissive-movement-allowed": "green",
    "protected-clearance": "yellow",
    "permissive-clearance": "yellow",
    "stop-and-remain": "red",
    "stop-then-proceed": "yellow",
    "dark": "unknown",
}

# 8방위 라벨 ↔ 중심 베어링(도)
DIRECTIONS = [
    ("nt", 0.0),   ("ne", 45.0),  ("et", 90.0),  ("se", 135.0),
    ("st", 180.0), ("sw", 225.0), ("wt", 270.0), ("nw", 315.0),
]


def _normalize_intersection(r: dict) -> dict | None:
    """API 키: itstId / mapCtptIntLat / mapCtptIntLot."""
    itst = _pick(r, "itstId", "ITST_ID", "itst_id")
    lat = _to_float(_pick(r, "mapCtptIntLat", "itstLat", "mapCtpntLat", "lat"))
    lng = _to_float(_pick(r, "mapCtptIntLot", "itstLng", "mapCtpntLng", "lng", "lon"))
    if not itst or lat is None or lng is None:
        return None
    if not (33 < lat < 39 and 124 < lng < 132):
        return None
    name = _pick(r, "itstNm", "itstName", "crsrdNm")
    return {"itstId": str(itst), "lat": lat, "lng": lng, "name": name}


def _normalize_signal(r: dict) -> dict | None:
    """
    한 교차로의 8방향 보행(Pdsg) 신호를 모두 추출.
    값(<dir>PdsgRmdrCs)은 deciseconds → 초로 환산.
    """
    itst = _pick(r, "itstId", "ITST_ID", "itst_id")
    if not itst:
        return None
    peds: dict[str, dict] = {}
    for code, bearing in DIRECTIONS:
        stat = r.get(f"{code}PdsgStatNm")
        rmdr = _to_float(r.get(f"{code}PdsgRmdrCs"))
        if not stat and rmdr is None:
            continue
        phase = _STAT_TO_PHASE.get(str(stat).strip().lower(), "unknown") if stat else "unknown"
        peds[code] = {
            "phase": phase,
            "remainingSec": int(round(rmdr / 10.0)) if rmdr is not None else None,
            "bearing": bearing,
            "statNm": stat,
        }
    if not peds:
        return None
    return {"itstId": str(itst), "peds": peds}


def _bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """from→to 방위(0=북, 90=동)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lng2 - lng1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


# 8방위 정의를 가지고 있지만 실제 응답엔 보통 2~4방위만 채워진다.
# 너무 엄격하면 정상 매칭까지 떨어뜨리므로, "반대 방향 오매칭"만 차단할 정도로
# 넉넉히 잡는다(±70°). 180° 차이는 항상 거부됨.
BEARING_TOLERANCE_DEG = 70.0


def _pick_ped_signal_for_bearing(peds: dict[str, dict], bearing: float) -> dict | None:
    """주어진 방위에 가장 가까운 보행 신호를 선택. 허용 오차 밖이면 None."""
    best: tuple[float, dict] | None = None
    for ped in peds.values():
        diff = abs(((ped["bearing"] - bearing + 180.0) % 360.0) - 180.0)
        if best is None or diff < best[0]:
            best = (diff, ped)
    if best is None or best[0] > BEARING_TOLERANCE_DEG:
        return None
    return best[1]


def _fetch_json(url: str) -> Any:
    resp = requests.get(url, timeout=8, headers={"Accept": "application/json"})
    resp.raise_for_status()
    return resp.json()


def _cached(cache: _Cache, ttl: float, fetcher, empty: Any) -> Any:
    """TTL 캐시. 업스트림 실패 시 기존 캐시 값을 유지하거나, 없으면 `empty` 반환."""
    now = time.time()
    with cache.lock:
        if cache.value is not None and now - cache.ts < ttl:
            return cache.value
    try:
        value = fetcher()
    except Exception as exc:  # pragma: no cover
        logging.warning("Seoul API fetch failed: %s", exc)
        with cache.lock:
            return cache.value if cache.value is not None else empty
    with cache.lock:
        cache.value = value
        cache.ts = now
    return value


def fetch_intersections() -> list[dict]:
    def _do() -> list[dict]:
        raw = _fetch_json(INTERSECTIONS_URL)
        out: dict[str, dict] = {}
        for rec in _walk_records(raw):
            n = _normalize_intersection(rec)
            if n:
                out[n["itstId"]] = n  # dedupe by itstId
        return list(out.values())

    return _cached(_intersection_cache, INTERSECTION_TTL, _do, empty=[])


def fetch_signals() -> dict[str, dict]:
    def _do() -> dict[str, dict]:
        raw = _fetch_json(SIGNALS_URL)
        out: dict[str, dict] = {}
        for rec in _walk_records(raw):
            n = _normalize_signal(rec)
            if n:
                out[n["itstId"]] = n
        return out

    return _cached(_signal_cache, SIGNAL_TTL, _do, empty={})


# ────────────────────────────────────────────────────────────────────────────
# Spatial join + 500m 필터
# ────────────────────────────────────────────────────────────────────────────


def attach_signals_to_crosswalks(
    crosswalks: list[Crosswalk],
    intersections: list[dict],
    signals: dict[str, dict],
    threshold_m: float = SPATIAL_JOIN_THRESHOLD_M,
) -> list[dict]:
    """
    공간 조인:
      1) 각 횡단보도 → 임계값(80m) 이내 가장 가까운 교차로
      2) 그 교차로의 8방향 보행 신호 중, 교차로→횡단보도 방위에 매칭되는 것 선택
    매칭 신호가 없는 횡단보도는 제거하지 않고 signal=None 으로 유지.
    """
    enriched: list[dict] = []
    for cw in crosswalks:
        best_itst: dict | None = None
        best_dist = threshold_m
        for inter in intersections:
            d = haversine(cw.lat, cw.lng, inter["lat"], inter["lng"])
            if d <= best_dist:
                best_dist = d
                best_itst = inter

        ped: dict | None = None
        if best_itst is not None:
            sig = signals.get(best_itst["itstId"])
            if sig:
                bearing = _bearing_deg(
                    best_itst["lat"], best_itst["lng"], cw.lat, cw.lng
                )
                ped = _pick_ped_signal_for_bearing(sig["peds"], bearing)

        signal_out = None
        if ped:
            signal_out = {
                "phase": ped["phase"],
                "remainingSec": ped["remainingSec"],
                "statNm": ped.get("statNm"),
            }

        enriched.append(
            {
                "id": cw.id,
                "name": cw.name,
                "gu": cw.gu,
                "kind": cw.kind,
                "lat": cw.lat,
                "lng": cw.lng,
                "road": cw.road,
                "signaled": cw.signaled,
                "risk": cw.risk,
                "itstId": best_itst["itstId"] if best_itst else None,
                "itstName": best_itst.get("name") if best_itst else None,
                "signal": signal_out,  # None → "정보 없음"
            }
        )
    return enriched


def filter_within_radius(
    items: list[dict], lat: float, lng: float, radius_m: float
) -> list[dict]:
    out: list[dict] = []
    for it in items:
        d = haversine(lat, lng, it["lat"], it["lng"])
        if d <= radius_m:
            out.append({**it, "distance": d})
    out.sort(key=lambda x: x["distance"])
    return out


def severity(item: dict) -> str:
    """프론트엔드 마커 색상 키."""
    sig = item.get("signal")
    if sig is None:
        # 신호 정보 없음 — CSV의 위험등급으로 기본값 결정
        risk = (item.get("risk") or "").strip()
        if risk == "위험":
            return "caution"
        return "low"
    phase = sig.get("phase")
    if phase == "red":
        return "danger"
    if phase == "green":
        return "low"
    if phase == "yellow":
        return "caution"
    return "low"


# ────────────────────────────────────────────────────────────────────────────
# Flask app
# ────────────────────────────────────────────────────────────────────────────

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

app = Flask(__name__)
ALL_CROSSWALKS: list[Crosswalk] = _load_crosswalks(CSV_PATH)
logging.info("Loaded %d crosswalks from CSV", len(ALL_CROSSWALKS))


def _crosswalks_in_bbox(lat: float, lng: float, radius_m: float) -> list[Crosswalk]:
    """1차 bbox 프리필터로 39k → 수십개 수준으로 좁힌다."""
    # 위도 1° ≈ 111km, 경도 1° ≈ 111km * cos(lat)
    dlat = radius_m / 111_000.0
    dlng = radius_m / (111_000.0 * max(math.cos(math.radians(lat)), 0.01))
    lo_lat, hi_lat = lat - dlat, lat + dlat
    lo_lng, hi_lng = lng - dlng, lng + dlng
    return [
        c
        for c in ALL_CROSSWALKS
        if lo_lat <= c.lat <= hi_lat and lo_lng <= c.lng <= hi_lng
    ]


@app.route("/")
def index() -> Any:
    return render_template("index.html", kakao_appkey=KAKAO_APPKEY)


@app.route("/api/nearby")
def api_nearby() -> Any:
    try:
        lat = float(request.args.get("lat", "37.5665"))
        lng = float(request.args.get("lng", "126.978"))
    except ValueError:
        return jsonify({"error": "lat/lng must be numbers"}), 400
    try:
        radius = float(request.args.get("radius", DEFAULT_RADIUS_M))
    except ValueError:
        radius = DEFAULT_RADIUS_M

    candidates = _crosswalks_in_bbox(lat, lng, radius)
    # bbox 매칭 교차로만 가져와도 충분하지만, 교차로 위치 변동성이 낮으므로 전체 캐시 사용.
    intersections = fetch_intersections()
    signals = fetch_signals()
    enriched = attach_signals_to_crosswalks(candidates, intersections, signals)
    filtered = filter_within_radius(enriched, lat, lng, radius)
    for it in filtered:
        it["severity"] = severity(it)

    return jsonify(
        {
            "origin": {"lat": lat, "lng": lng},
            "radius": radius,
            "count": len(filtered),
            "items": filtered,
            "stats": {
                "totalCsvCrosswalks": len(ALL_CROSSWALKS),
                "bboxCandidates": len(candidates),
                "intersectionsLoaded": len(intersections),
                "signalsLoaded": len(signals),
            },
        }
    )


@app.route("/healthz")
def healthz() -> Any:
    return {"ok": True, "crosswalks": len(ALL_CROSSWALKS)}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
