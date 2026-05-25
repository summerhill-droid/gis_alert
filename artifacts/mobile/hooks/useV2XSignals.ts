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
  /** 교차로명(있으면 grey 마커 라벨로 사용). */
  name?: string;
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
    // 교차로 위치는 거의 변하지 않지만 첫 fetch 가 실패하면 마커가 영영
    // 안 뜬다. 따라서 (a) 재시도 + (b) 데이터 비어있을 때만 30초 주기로
    // 재시도해서 결국 한 번은 캐시에 채워 넣는다. 일단 채워지면
    // staleTime 덕분에 추가 호출이 일어나지 않는다.
    retry: 3,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15_000),
    refetchInterval: (q) => (q.state.data && q.state.data.length > 0 ? false : 30_000),
    refetchIntervalInBackground: true,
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

  // 신호 fetch 가 실패했거나 비어 있어도 교차로 위치 데이터만으로 grey 마커를 표시.
  // signals 없을 때 byId 가 비어 있으므로 자연스럽게 모든 교차로가 grey 로 폴백된다.
  const signalsErrored = signalsQ.isError;

  return useMemo<V2XMarker[]>(() => {
    const intersections = intersectionsQ.data ?? [];
    if (!intersections.length) return [];

    const signals = signalsErrored ? [] : signalsQ.data ?? [];
    const byId = new Map<string, Signal>();
    for (const s of signals) byId.set(s.itstId, s);

    // 교차로도 itstId 기준 dedupe — findRecords() 가 트리 재탐색으로
    // 같은 itstId 를 중복 수집할 수 있으므로 마커 중복 방지.
    const seenItst = new Set<string>();
    const out: V2XMarker[] = [];
    for (const i of intersections) {
      if (seenItst.has(i.itstId)) continue;
      seenItst.add(i.itstId);
      const sig = byId.get(i.itstId);
      const color: V2XMarker["color"] = !sig
        ? "grey"
        : sig.phase === "green"
        ? "green"
        : sig.phase === "red"
        ? "red"
        : "grey";
      out.push({
        itstId: i.itstId,
        lat: i.lat,
        lng: i.lng,
        color,
        remainingSec: sig?.remainingSec,
        name: i.name,
      });
    }
    return out;
  }, [intersectionsQ.data, signalsQ.data, signalsErrored]);
}
