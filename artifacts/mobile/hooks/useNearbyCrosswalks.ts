import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  fetchSignals,
  getIntersections,
  mergeAndFilter,
  type MergedCrosswalk,
} from "@/services/seoulSignals";

type Origin = { lat: number; lng: number } | null;

export type NearbyState = {
  data: MergedCrosswalk[];
  isLoading: boolean;
  hasIntersections: boolean;
  intersectionError?: string;
  signalError?: string;
};

export function useNearbyCrosswalks(origin: Origin, radius = 500): NearbyState {
  // 교차로 위치는 로컬 xlsx 번들에서 즉시 로드.
  const intersections = useMemo(() => getIntersections(), []);

  const signalsQ = useQuery({
    queryKey: ["seoul", "signals"],
    queryFn: fetchSignals,
    refetchInterval: 2000, // real-time phase + remaining time
    staleTime: 0,
    retry: 1,
  });

  const data = useMemo(() => {
    if (!origin) return [];
    const signals = signalsQ.data ?? [];
    if (!intersections.length) return [];
    return mergeAndFilter(intersections, signals, origin, radius);
  }, [origin, intersections, signalsQ.data, radius]);

  return {
    data,
    isLoading: false,
    hasIntersections: intersections.length > 0,
    intersectionError: undefined,
    signalError: signalsQ.error instanceof Error ? signalsQ.error.message : undefined,
  };
}
