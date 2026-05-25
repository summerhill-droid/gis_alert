import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  fetchIntersections,
  fetchSignals,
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
  const intersectionsQ = useQuery({
    queryKey: ["seoul", "intersections"],
    queryFn: fetchIntersections,
    staleTime: 1000 * 60 * 60, // intersection geometry rarely changes
    gcTime: 1000 * 60 * 60,
    retry: 1,
  });

  const signalsQ = useQuery({
    queryKey: ["seoul", "signals"],
    queryFn: fetchSignals,
    refetchInterval: 2000, // real-time phase + remaining time
    staleTime: 0,
    retry: 1,
  });

  const data = useMemo(() => {
    if (!origin) return [];
    const intersections = intersectionsQ.data ?? [];
    const signals = signalsQ.data ?? [];
    if (!intersections.length) return [];
    return mergeAndFilter(intersections, signals, origin, radius);
  }, [origin, intersectionsQ.data, signalsQ.data, radius]);

  return {
    data,
    isLoading: intersectionsQ.isLoading,
    hasIntersections: (intersectionsQ.data?.length ?? 0) > 0,
    intersectionError:
      intersectionsQ.error instanceof Error ? intersectionsQ.error.message : undefined,
    signalError: signalsQ.error instanceof Error ? signalsQ.error.message : undefined,
  };
}
