import { useMemo } from "react";

import { useProtection } from "@/contexts/ProtectionContext";
import { useBehaviorPrediction } from "@/hooks/useBehaviorPrediction";
import {
  useNearbyCsvCrosswalks,
  type NearbyCsvCrosswalk,
} from "@/hooks/useNearbyCsvCrosswalks";
import { useV2XSignals } from "@/hooks/useV2XSignals";
import {
  angleDiff,
  bearing,
  matchV2XSignal,
} from "@/services/matchV2XSignal";
import { buildSmartAlert, type SmartAlertResult } from "@/services/alertLogic";

// 화면 표시용으로는 넓게 찾음
// 그래야 30m 밖이어도 "가까운 횡단보도"와 거리가 표시됨
const CROSSWALK_DISPLAY_RADIUS_M = 500;

// 알림 판단용 기준
const ALERT_CONTEXT_RADIUS_M = 30;

// 진행방향 기반 선택 허용 오차
const MAX_HEADING_ERROR_DEG = 70;

type PositionWithHeading = {
  lat: number;
  lng: number;
  heading?: number | null;
};

type SelectedCrosswalk = NearbyCsvCrosswalk & {
  headingError?: number;
  selectionReason: "heading" | "nearest";
};

function isValidHeading(heading: unknown): heading is number {
  return (
    typeof heading === "number" &&
    Number.isFinite(heading) &&
    heading >= 0 &&
    heading <= 360
  );
}

/**
 * 진행방향 기반 횡단보도 선택
 *
 * 핵심:
 * 1. 화면 표시용으로는 500m 이내 횡단보도를 불러옴
 * 2. 30m 이내 후보가 있으면 그 안에서 진행방향 기반 선택
 * 3. 30m 이내 후보가 없으면 가장 가까운 횡단보도를 표시만 함
 * 4. 알림 단계는 distanceM 기준으로 buildSmartAlert에서 판단함
 */
function selectCrosswalkByHeading(
  position: PositionWithHeading,
  candidates: NearbyCsvCrosswalk[],
): SelectedCrosswalk | undefined {
  if (!candidates.length) return undefined;

  // useNearbyCsvCrosswalks 결과는 거리순 정렬되어 있음
  const nearest = candidates[0];

  // 30m 이내 후보만 알림 맥락 후보로 사용
  const alertContextCandidates = candidates.filter(
    (c) => c.distance <= ALERT_CONTEXT_RADIUS_M,
  );

  // 30m 안에 횡단보도가 없으면 가장 가까운 횡단보도를 표시만 함
  // 이 경우 buildSmartAlert에서 30m 밖으로 판단되어 OFF가 됨
  if (!alertContextCandidates.length) {
    return {
      ...nearest,
      selectionReason: "nearest",
    };
  }

  // heading이 없으면 30m 이내 후보 중 가장 가까운 횡단보도 선택
  if (!isValidHeading(position.heading)) {
    return {
      ...alertContextCandidates[0],
      selectionReason: "nearest",
    };
  }

  let best: NearbyCsvCrosswalk | undefined;
  let bestHeadingError = Infinity;

  for (const c of alertContextCandidates) {
    const crosswalkBearing = bearing(
      { lat: position.lat, lng: position.lng },
      { lat: c.lat, lng: c.lng },
    );

    const error = angleDiff(position.heading, crosswalkBearing);

    if (error < bestHeadingError) {
      bestHeadingError = error;
      best = c;
    }
  }

  // 진행방향과 너무 다른 후보밖에 없으면 30m 이내 최단거리 후보 사용
  if (!best || bestHeadingError > MAX_HEADING_ERROR_DEG) {
    return {
      ...alertContextCandidates[0],
      selectionReason: "nearest",
    };
  }

  return {
    ...best,
    headingError: Math.round(bestHeadingError),
    selectionReason: "heading",
  };
}

export function useSmartAlert(): SmartAlertResult {
  const { position } = useProtection();

  // 현재는 임시 행동값, 나중에는 하윤이 ML API 결과
  const behavior = useBehaviorPrediction();

  // 여기 중요
  // 30m가 아니라 500m로 찾아야 30m 밖에서도 가까운 횡단보도 이름/거리 표시 가능
  const nearbyCrosswalks = useNearbyCsvCrosswalks(
    position,
    CROSSWALK_DISPLAY_RADIUS_M,
    2000,
  );

  // V2X도 현재 위치 기준으로 호출
  const v2xSignals = useV2XSignals(position);

  return useMemo(() => {
    const selectedCrosswalk = selectCrosswalkByHeading(
      position,
      nearbyCrosswalks,
    );

    const matchedSignal = matchV2XSignal(selectedCrosswalk, v2xSignals);

    return buildSmartAlert({
      distanceM: selectedCrosswalk?.distance,
      behavior,
      signalState: matchedSignal?.statNm ?? matchedSignal?.phase,
      remainingSec: matchedSignal?.remainingSec,
      crosswalkName:
        selectedCrosswalk?.intersection ||
        selectedCrosswalk?.address ||
        selectedCrosswalk?.id,
      intersectionName: matchedSignal?.intersectionName,
      angleError: matchedSignal?.angleError,
      headingError: selectedCrosswalk?.headingError,
      crosswalkSelectionReason: selectedCrosswalk?.selectionReason,
    });
  }, [position, nearbyCrosswalks, v2xSignals, behavior]);
}