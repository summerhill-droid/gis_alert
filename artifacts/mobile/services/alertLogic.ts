export type Behavior = "Baseline" | "Navigation" | "Typing" | "Watching";

export type AlertLevel = "OFF" | "주의" | "경고" | "위험";

export type DistanceZone = "far" | "approach" | "near";

export type SignalState =
  | "protected-to-allowed"
  | "protected-movement-allowed"
  | "permissive-movement-allowed"
  | "protected-clearance"
  | "permissive-clearance"
  | "stop-and-remain"
  | "stop-then-proceed"
  | "dark"
  | "green"
  | "red"
  | "grey"
  | "unknown";

export type SmartAlertResult = {
  level: AlertLevel;
  title: string;
  message: string;
  reason: string;
  distanceZone: DistanceZone;
  distanceM?: number;
  behavior: Behavior;
  signalState: SignalState;
  remainingSec?: number;
  crosswalkName?: string;
  intersectionName?: string;

  // 진행방향 기반 횡단보도 선택 결과 확인용
  headingError?: number;
  crosswalkSelectionReason?: "heading" | "nearest";

  // V2X 방향별 신호 매칭 결과 확인용
  angleError?: number;
};

export function getDistanceZone(distanceM?: number | null): DistanceZone {
  if (distanceM == null || !Number.isFinite(distanceM)) return "far";
  if (distanceM > 30) return "far";
  if (distanceM > 10) return "approach";
  return "near";
}

export function getAlertLevel(
  distanceM: number | undefined,
  behavior: Behavior,
): AlertLevel {
  const zone = getDistanceZone(distanceM);

  // 30m 밖이면 횡단보도 맥락이 약하므로 알림 없음
  if (zone === "far") return "OFF";

  // Baseline은 일반 보행 또는 비몰입 상태로 보고 알림 없음
  if (behavior === "Baseline") return "OFF";

  // 10m 밖 ~ 30m 이내
  if (zone === "approach") {
    if (behavior === "Navigation") return "주의";
    if (behavior === "Typing") return "경고";
    if (behavior === "Watching") return "경고";
  }

  // 10m 이내
  if (zone === "near") {
    if (behavior === "Navigation") return "경고";
    if (behavior === "Typing") return "위험";
    if (behavior === "Watching") return "위험";
  }

  return "OFF";
}

export function normalizeSignalState(raw?: string | null): SignalState {
  const s = String(raw ?? "").toLowerCase().trim();

  if (!s) return "unknown";

  if (s.includes("protected-to-allowed")) return "protected-to-allowed";
  if (s.includes("protected-movement-allowed")) return "protected-movement-allowed";
  if (s.includes("permissive-movement-allowed")) return "permissive-movement-allowed";
  if (s.includes("protected-clearance")) return "protected-clearance";
  if (s.includes("permissive-clearance")) return "permissive-clearance";
  if (s.includes("stop-and-remain")) return "stop-and-remain";
  if (s.includes("stop-then-proceed")) return "stop-then-proceed";
  if (s.includes("dark")) return "dark";

  // useV2XSignals에서 color 값만 넘어오는 경우 대비
  if (s === "green") return "green";
  if (s === "red") return "red";
  if (s === "grey") return "grey";

  return "unknown";
}

export function getAlertTitle(level: AlertLevel): string {
  if (level === "주의") return "주의 알림";
  if (level === "경고") return "경고 알림";
  if (level === "위험") return "위험 알림";
  return "알림 없음";
}

export function getBehaviorLabelKo(behavior: Behavior): string {
  if (behavior === "Baseline") return "일반 보행";
  if (behavior === "Navigation") return "지도 사용";
  if (behavior === "Typing") return "타이핑";
  if (behavior === "Watching") return "영상 시청";
  return "행동 확인 중";
}

export function getSignalLabelKo(signalState: SignalState): string {
  if (
    signalState === "protected-to-allowed" ||
    signalState === "protected-movement-allowed" ||
    signalState === "green"
  ) {
    return "보행 신호";
  }

  if (signalState === "permissive-movement-allowed") {
    return "우회전 주의 신호";
  }

  if (signalState === "protected-clearance") {
    return "신호 종료 임박";
  }

  if (signalState === "permissive-clearance") {
    return "우회전 주의·신호 종료 임박";
  }

  if (signalState === "stop-and-remain" || signalState === "red") {
    return "정지 신호";
  }

  if (signalState === "stop-then-proceed") {
    return "주의 후 진행 신호";
  }

  if (signalState === "dark" || signalState === "grey") {
    return "신호 정보 없음";
  }

  return "신호 확인 중";
}

export function getAlertMessage(
  level: AlertLevel,
  signalState: SignalState,
): string {
  if (level === "OFF") return "";

  const isGreen =
    signalState === "protected-to-allowed" ||
    signalState === "protected-movement-allowed" ||
    signalState === "green";

  const isRightTurnGreen = signalState === "permissive-movement-allowed";

  const isClearance =
    signalState === "protected-clearance" ||
    signalState === "permissive-clearance";

  const isRed =
    signalState === "stop-and-remain" ||
    signalState === "red";

  const isNoSignal =
    signalState === "dark" ||
    signalState === "grey" ||
    signalState === "unknown";

  if (isGreen) {
    if (level === "주의") {
      return "전방 횡단보도입니다. 전방을 주시하세요.";
    }
    if (level === "경고") {
      return "횡단보도 접근 중입니다. 스마트폰을 내리고 전방을 주시하세요.";
    }
    if (level === "위험") {
      return "횡단보도 근접 상태에서 스마트폰 사용이 감지되었습니다. 즉시 폰을 내리고 전방을 보세요.";
    }
  }

  if (isRightTurnGreen) {
    if (level === "주의") {
      return "전방 횡단보도입니다. 우회전 차량에 주의하세요.";
    }
    if (level === "경고") {
      return "우회전 차량 위험이 있습니다. 스마트폰을 내리고 주변을 확인하세요.";
    }
    if (level === "위험") {
      return "우회전 차량 위험이 있습니다. 즉시 폰을 내리고 주변을 확인하세요.";
    }
  }

  if (isClearance) {
    if (level === "주의") {
      return "신호가 곧 바뀔 수 있습니다. 전방을 주시하세요.";
    }
    if (level === "경고") {
      return "신호 종료가 임박했습니다. 스마트폰을 내리고 멈출 준비를 하세요.";
    }
    if (level === "위험") {
      return "신호 종료가 임박했습니다. 즉시 폰을 내리고 주변을 확인하세요.";
    }
  }

  if (isRed) {
    if (level === "주의") {
      return "빨간불입니다. 전방 신호를 확인하세요.";
    }
    if (level === "경고") {
      return "빨간불입니다. 스마트폰을 내리고 멈추세요.";
    }
    if (level === "위험") {
      return "빨간불입니다. 즉시 멈추고 폰을 내리세요.";
    }
  }

  if (isNoSignal) {
    if (level === "주의") {
      return "전방 횡단보도입니다. 좌우를 확인하세요.";
    }
    if (level === "경고") {
      return "신호 정보가 없습니다. 스마트폰을 내리고 주변을 확인하세요.";
    }
    if (level === "위험") {
      return "횡단보도 근접 상태입니다. 즉시 폰을 내리고 주변을 확인하세요.";
    }
  }

  return "전방을 주시하세요.";
}

export function getDistanceZoneLabelKo(zone: DistanceZone): string {
  if (zone === "far") return "30m 밖";
  if (zone === "approach") return "10m 밖~30m 이내";
  if (zone === "near") return "10m 이내";
  return "거리 확인 중";
}

export function getAlertReason(input: {
  distanceM?: number;
  behavior: Behavior;
  level: AlertLevel;
  distanceZone: DistanceZone;
  signalState: SignalState;
}): string {
  const distanceText =
    typeof input.distanceM === "number"
      ? `${Math.round(input.distanceM)}m`
      : "거리 확인 불가";

  if (input.distanceZone === "far") {
    return `가까운 횡단보도까지 ${distanceText}로 30m 밖이므로 알림을 발생시키지 않음`;
  }

  if (input.behavior === "Baseline") {
    return `행동분류값이 Baseline이므로 일반 보행 또는 비몰입 상태로 판단하여 알림을 발생시키지 않음`;
  }

  if (input.distanceZone === "approach") {
    if (input.behavior === "Navigation") {
      return `횡단보도 10~30m 접근 구간에서 Navigation 행동이 감지되어 주의 단계로 판단`;
    }

    if (input.behavior === "Typing") {
      return `횡단보도 10~30m 접근 구간에서 Typing 행동이 감지되어 경고 단계로 판단`;
    }

    if (input.behavior === "Watching") {
      return `횡단보도 10~30m 접근 구간에서 Watching 행동이 감지되어 경고 단계로 판단`;
    }
  }

  if (input.distanceZone === "near") {
    if (input.behavior === "Navigation") {
      return `횡단보도 10m 이내 근접 구간에서 Navigation 행동이 감지되어 경고 단계로 판단`;
    }

    if (input.behavior === "Typing") {
      return `횡단보도 10m 이내 근접 구간에서 Typing 행동이 감지되어 위험 단계로 판단`;
    }

    if (input.behavior === "Watching") {
      return `횡단보도 10m 이내 근접 구간에서 Watching 행동이 감지되어 위험 단계로 판단`;
    }
  }

  return `거리구간, 행동분류값, V2X 신호 상태를 종합하여 ${input.level} 단계로 판단`;
}

  export function buildSmartAlert(input: {
    distanceM?: number;
    behavior: Behavior;
    signalState?: string | null;
    remainingSec?: number;
    crosswalkName?: string;
    intersectionName?: string;
    headingError?: number;
    crosswalkSelectionReason?: "heading" | "nearest";
    angleError?: number;
  }): SmartAlertResult {
    const signalState = normalizeSignalState(input.signalState);
    const level = getAlertLevel(input.distanceM, input.behavior);
    const distanceZone = getDistanceZone(input.distanceM);
    
    return {
      level,
      title: getAlertTitle(level),
      message: getAlertMessage(level, signalState),
      reason: getAlertReason({
        distanceM: input.distanceM,
        behavior: input.behavior,
        level,
        distanceZone,
        signalState,
      }),
      distanceZone,
      distanceM: input.distanceM,
      behavior: input.behavior,
      signalState,
      remainingSec: input.remainingSec,
      crosswalkName: input.crosswalkName,
      intersectionName: input.intersectionName,
      headingError: input.headingError,
      crosswalkSelectionReason: input.crosswalkSelectionReason,
      angleError: input.angleError,
    };
}