const BASE = "https://t-data.seoul.go.kr/apig/apiman-gateway/tapi";
const KEY = "8408a984-5a57-40a2-9193-38c8873c040d";

export const CROSSROAD_URL = `${BASE}/v2xCrossroadMapInformation/1.0?apikey=${KEY}`;
export const SIGNAL_URL = `${BASE}/v2xSignalPhaseTimingFusionInformation/1.0?apikey=${KEY}`;

export type Intersection = {
  itstId: string;
  lat: number;
  lng: number;
  name?: string;
  raw: Record<string, unknown>;
};

export type Phase = "red" | "green" | "yellow" | "unknown";

export type Signal = {
  itstId: string;
  phase: Phase;
  phaseLabel?: string;
  remainingSec?: number;
  raw: Record<string, unknown>;
};

export type MergedCrosswalk = Intersection & {
  signal?: Signal;
  distance: number;
};

// ────────────────────────────────────────────────────────────────────────────
// Geo helpers
// ────────────────────────────────────────────────────────────────────────────

export function haversine(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// ────────────────────────────────────────────────────────────────────────────
// Flexible parsers (Seoul T-Data response shapes vary across endpoints)
// ────────────────────────────────────────────────────────────────────────────

function pickStr(r: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === "string" && v.length) return v;
    if (typeof v === "number") return String(v);
  }
  return undefined;
}

function pickNum(r: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
      const n = parseFloat(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

// Walk the JSON tree and pull out every plain object that looks like a
// record (contains an itstId-shaped field). Some Seoul endpoints wrap data
// several levels deep (header/body/items, response/result/rows, etc) and
// arrays may be heterogeneous, so we test each element individually.
function hasItstId(r: Record<string, unknown>): boolean {
  return "itstId" in r || "ITST_ID" in r || "itst_id" in r;
}

function findRecords(data: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const seen = new Set<unknown>();
  const stack: unknown[] = [data];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== "object") continue;
    if (seen.has(v)) continue;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) stack.push(x);
    } else {
      const r = v as Record<string, unknown>;
      if (hasItstId(r)) out.push(r);
      for (const x of Object.values(r)) stack.push(x);
    }
  }
  return out;
}

function normalizeIntersection(r: Record<string, unknown>): Intersection | null {
  const itstId = pickStr(r, "itstId", "ITST_ID", "itst_id");
  const lat = pickNum(
    r,
    "mapCtpntLat",
    "itstLat",
    "lat",
    "LAT",
    "latitude",
    "mapNodeLat",
    "ctpntLat",
    "mapCntrLat",
  );
  const lng = pickNum(
    r,
    "mapCtpntLng",
    "itstLng",
    "lng",
    "LNG",
    "lon",
    "longitude",
    "mapNodeLng",
    "ctpntLng",
    "mapCntrLng",
  );
  if (!itstId || lat === undefined || lng === undefined) return null;
  // sanity check — Seoul roughly 37.4–37.7 lat, 126.7–127.2 lng
  if (lat < 33 || lat > 39 || lng < 124 || lng > 132) return null;
  return {
    itstId,
    lat,
    lng,
    name: pickStr(r, "itstNm", "itstName", "name", "crsrdNm"),
    raw: r,
  };
}

function classifyPhase(label?: string, raw?: string): Phase {
  const s = `${label ?? ""} ${raw ?? ""}`.toLowerCase();
  if (s.includes("녹") || /\bgreen|^g\b|^2\b|^go\b/.test(s)) return "green";
  if (s.includes("적") || /\bred|^r\b|^1\b|stop/.test(s)) return "red";
  if (s.includes("황") || /\byellow|^y\b|^3\b|amber/.test(s)) return "yellow";
  return "unknown";
}

function normalizeSignal(r: Record<string, unknown>): Signal | null {
  const itstId = pickStr(r, "itstId", "ITST_ID", "itst_id");
  if (!itstId) return null;
  const remaining = pickNum(
    r,
    "minEndTime",
    "remainingTime",
    "remainTime",
    "phaseRemainingTime",
    "scheduledTime",
    "phsTime",
    "remainSec",
  );
  const phaseLabel = pickStr(r, "phaseTyNm", "phaseNm", "signalNm", "phaseName");
  const phaseRaw = pickStr(r, "phaseNo", "phase", "phaseStatus", "currentPhase", "phaseTy");
  return {
    itstId,
    phase: classifyPhase(phaseLabel, phaseRaw),
    phaseLabel,
    remainingSec: remaining,
    raw: r,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Fetchers
// ────────────────────────────────────────────────────────────────────────────

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("응답을 JSON으로 해석할 수 없습니다");
  }
}

export async function fetchIntersections(): Promise<Intersection[]> {
  const data = await fetchJson(CROSSROAD_URL);
  return findRecords(data).map(normalizeIntersection).filter((x): x is Intersection => !!x);
}

export async function fetchSignals(): Promise<Signal[]> {
  const data = await fetchJson(SIGNAL_URL);
  return findRecords(data).map(normalizeSignal).filter((x): x is Signal => !!x);
}

// ────────────────────────────────────────────────────────────────────────────
// Merge + filter
// ────────────────────────────────────────────────────────────────────────────

export function mergeAndFilter(
  intersections: Intersection[],
  signals: Signal[],
  origin: { lat: number; lng: number },
  radiusMeters = 500,
): MergedCrosswalk[] {
  // Dedupe by itstId — keep the most recently seen entry for each id.
  const signalById = new Map<string, Signal>();
  for (const s of signals) signalById.set(s.itstId, s);

  const intersectionById = new Map<string, Intersection>();
  for (const i of intersections) intersectionById.set(i.itstId, i);

  const merged: MergedCrosswalk[] = [];
  for (const i of intersectionById.values()) {
    const distance = haversine(origin, { lat: i.lat, lng: i.lng });
    if (distance > radiusMeters) continue;
    merged.push({ ...i, signal: signalById.get(i.itstId), distance });
  }
  merged.sort((a, b) => a.distance - b.distance);
  return merged;
}
