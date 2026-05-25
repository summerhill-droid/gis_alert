import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  fetchIntersections,
  fetchSignals,
  type Signal,
} from "@/services/seoulSignals";

export type V2XMarker = {
  itstId: string;
  lat: number;
  lng: number;
  /** 마커 색상 결정용. */
  color: "green" | "red" | "grey";
  remainingSec?: number;
};

/**
 * 서울 V2X SPaT/Map API 두 종을 itstId로 머지해 지도 마커용 배열을 만든다.
 * - 신호는 2초마다 자동 갱신.
 * - 업스트림 오류는 조용히 무시(재시도 0) — 다음 폴링 주기에서 자연 복구.
 * - 교차로 위치는 거의 변하지 않으므로 1시간 캐시.
 */
export function useV2XSignals(): V2XMarker[] {
  const intersectionsQ = useQuery({
    queryKey: ["seoul", "intersections"],
    queryFn: fetchIntersections,
    staleTime: 1000 * 60 * 60,
    gcTime: 1000 * 60 * 60,
    retry: 0,
    refetchOnWindowFocus: false,
  });

  const signalsQ = useQuery({
    queryKey: ["seoul", "signals"],
    queryFn: fetchSignals,
    refetchInterval: 2000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: 0,
    refetchOnWindowFocus: false,
  });

  // 가장 최근 신호 fetch 가 실패하면 stale 한 마커가 무한정 남지 않도록 즉시 비운다.
  // (react-query 는 실패 시 직전 성공 data 를 유지하므로 명시적으로 처리해야 함.)
  const signalsErrored = signalsQ.isError;

  return useMemo<V2XMarker[]>(() => {
    if (signalsErrored) return [];
    const intersections = intersectionsQ.data ?? [];
    const signals = signalsQ.data ?? [];
    if (!intersections.length || !signals.length) return [];

    const byId = new Map<string, Signal>();
    for (const s of signals) byId.set(s.itstId, s);

    // 교차로도 itstId 기준 dedupe — findRecords() 가 트리 재탐색으로
    // 같은 itstId 를 중복 수집할 수 있으므로 마커 중복 방지.
    const seenItst = new Set<string>();
    const out: V2XMarker[] = [];
    for (const i of intersections) {
      if (seenItst.has(i.itstId)) continue;
      const sig = byId.get(i.itstId);
      if (!sig) continue;
      seenItst.add(i.itstId);
      const color: V2XMarker["color"] =
        sig.phase === "green" ? "green" : sig.phase === "red" ? "red" : "grey";
      out.push({
        itstId: i.itstId,
        lat: i.lat,
        lng: i.lng,
        color,
        remainingSec: sig.remainingSec,
      });
    }
    return out;
  }, [intersectionsQ.data, signalsQ.data, signalsErrored]);
}
