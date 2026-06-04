import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  fetchSignals,
  getIntersections,
  haversine,
  DIR_BEARING,
  type Signal,
  type Phase,
} from "@/services/seoulSignals";

export type DirSignalOut = {
  bearing: number;
  phase: Phase;
  remainingSec?: number;
  statNm?: string;
};

export type V2XMarker = {
  itstId: string;
  lat: number;
  lng: number;
  color: "green" | "red" | "grey";
  remainingSec?: number;
  name?: string;
  dirs: DirSignalOut[];
  isNearest?: boolean;
};

function phaseToColor(p: Phase): "green" | "red" | "grey" {
  return p === "green" ? "green" : p === "red" ? "red" : "grey";
}

const NEARBY_RADIUS_M = 1000;
const MAX_NEARBY = 5;
const COVERAGE_RADIUS_M = 3000;

// API는 20초마다만 새로 호출하고,
// 화면 표시는 이 tick으로 1초마다 remainingSec를 감소시킨다.
const API_REFETCH_INTERVAL_MS = 20000;
const API_STALE_TIME_MS = 18000;
const LOCAL_TICK_MS = 1000;

function getLiveRemainingSec(
  baseRemainingSec: number | undefined,
  dataUpdatedAt: number,
  nowMs: number,
): number | undefined {
  if (typeof baseRemainingSec !== "number" || !Number.isFinite(baseRemainingSec)) {
    return undefined;
  }

  if (!dataUpdatedAt) {
    return Math.max(0, Math.round(baseRemainingSec));
  }

  const elapsedSec = Math.floor((nowMs - dataUpdatedAt) / 1000);
  return Math.max(0, Math.round(baseRemainingSec - elapsedSec));
}

/**
 * 내 위치(origin) 기준:
 * - 가까운 5개 → 풀 방위 데이터(isNearest=true): 녹/적 + 1초 카운트다운
 * - 반경 3km 안에서 신호가 들어오는 그 외 교차로 → 회색 커버리지 마커
 *
 * 핵심:
 * API는 20초마다 호출하지만, remainingSec는 앱 내부에서 1초마다 감소시켜 반환한다.
 */
export function useV2XSignals(origin?: { lat: number; lng: number }): V2XMarker[] {
  const intersections = useMemo(() => getIntersections(), []);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, LOCAL_TICK_MS);

    return () => clearInterval(timer);
  }, []);

  const gx = origin ? Math.round(origin.lat * 1000) : 0;
  const gy = origin ? Math.round(origin.lng * 1000) : 0;

  const nearbyIds = useMemo(() => {
    if (!origin) return [];

    return intersections
      .map((i) => ({
        id: i.itstId,
        d: haversine(origin, { lat: i.lat, lng: i.lng }),
      }))
      .filter((x) => x.d <= NEARBY_RADIUS_M)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_NEARBY)
      .map((x) => x.id);
  }, [intersections, gx, gy, origin]);

  console.log("[V2X] origin=", origin, "nearby=", nearbyIds.length, nearbyIds);

  const q = useQuery({
    queryKey: ["seoul", "signals", "full"],
    queryFn: () => fetchSignals(),
    enabled: !!origin,
    refetchInterval: API_REFETCH_INTERVAL_MS,
    staleTime: API_STALE_TIME_MS,
    retry: 0,
    refetchOnWindowFocus: false,
  });

  return useMemo<V2XMarker[]>(() => {
    const data = q.data ?? [];
    if (!data.length) return [];

    const dataUpdatedAt = q.dataUpdatedAt || nowMs;

    const byId = new Map<string, Signal>();
    for (const s of data) {
      byId.set(s.itstId, s);
    }

    const intersectionById = new Map<string, (typeof intersections)[number]>();
    for (const i of intersections) {
      intersectionById.set(i.itstId, i);
    }

    const nearestSet = new Set(nearbyIds);
    const out: V2XMarker[] = [];

    // 1. 가까운 5개: 실제 신호 + 방위별 카운트다운
    for (const id of nearbyIds) {
      const i = intersectionById.get(id);
      if (!i) continue;

      const sig = byId.get(id);
      const dirs: DirSignalOut[] = [];

      if (sig?.dirs?.length) {
        for (const d of sig.dirs) {
          const bearing = DIR_BEARING[d.dir];
          if (bearing === undefined) continue;

          dirs.push({
            bearing,
            phase: d.phase,
            remainingSec: getLiveRemainingSec(
              d.remainingSec,
              dataUpdatedAt,
              nowMs,
            ),
            statNm: d.label,
          });
        }
      }

      out.push({
        itstId: i.itstId,
        lat: i.lat,
        lng: i.lng,
        color: sig ? phaseToColor(sig.phase) : "grey",
        remainingSec: getLiveRemainingSec(
          sig?.remainingSec,
          dataUpdatedAt,
          nowMs,
        ),
        name: i.name,
        dirs,
        isNearest: true,
      });
    }

    // 2. 반경 내 신호 있는 그 외 교차로: 회색 커버리지 마커
    let coverage = 0;

    for (const s of data) {
      if (nearestSet.has(s.itstId)) continue;

      const i = intersectionById.get(s.itstId);
      if (!i) continue;

      if (origin && haversine(origin, { lat: i.lat, lng: i.lng }) > COVERAGE_RADIUS_M) {
        continue;
      }

      out.push({
        itstId: i.itstId,
        lat: i.lat,
        lng: i.lng,
        color: "grey",
        name: i.name,
        dirs: [],
        isNearest: false,
      });

      coverage++;
    }

    console.log(
      `[V2X] 표시: 가까운 ${nearbyIds.length}개 + 커버리지(회색) ${coverage}개 / tick=${new Date(
        nowMs,
      ).toLocaleTimeString()}`,
    );

    return out;
  }, [
    intersections,
    nearbyIds,
    q.data,
    q.dataUpdatedAt,
    gx,
    gy,
    nowMs,
    origin,
  ]);
}