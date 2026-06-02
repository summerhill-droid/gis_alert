// signalType.ts
// ─────────────────────────────────────────────────────────────────────────
// [가은 담당 · 신호 인지]  V2X 보행 신호가 "무슨 종류"인지 식별.
// seoulSignals.ts 는 그대로 두고, 이미 저장돼 있는 DirSignal.label(원본 상태 문자열)을
// 읽어서 종류를 식별한다. (seoulSignals.ts 수정 불필요)
//
// 채연에게 넘기는 code 값은 항상 아래 6개 중 하나:
//   protected-Movement-Allowed / permissive-Movement-Allowed
//   protected-clearance / permissive-clearance / stop-And-Remain / dark
// ─────────────────────────────────────────────────────────────────────────

import type { DirSignal } from "./seoulSignals";

export type SignalPhaseCode =
  | "protected-Movement-Allowed"  // 보호 보행 녹색
  | "permissive-Movement-Allowed" // 비보호 보행 녹색
  | "protected-clearance"         // 보행 정리 (점멸)
  | "permissive-clearance"
  | "stop-And-Remain"             // 정지 (적색)
  | "dark";                       // 신호 정보 없음

export type LightColor = "red" | "green" | "flashing" | "dark";

export interface SignalType {
  code: SignalPhaseCode; // ← 채연에게 넘기는 핵심 값
  color: LightColor;
  kind: string;          // 한국어 종류명 (지도 표시용)
  canCross: boolean;     // 참고용
  caution: boolean;      // 참고용 (비보호 등 차량 주의)
}

// key = 정규화 문자열. 'protected-Movement-Allowed' / 'protectedMovementAllowed'
// / 'PROTECTED_MOVEMENT_ALLOWED' 어떤 형식이든 매칭됨.
const TABLE: Record<string, SignalType> = {
  protectedmovementallowed:  { code: "protected-Movement-Allowed",  color: "green",    kind: "보호 보행 녹색",   canCross: true,  caution: false },
  permissivemovementallowed: { code: "permissive-Movement-Allowed", color: "green",    kind: "비보호 보행 녹색", canCross: true,  caution: true  },
  protectedclearance:        { code: "protected-clearance",         color: "flashing", kind: "보행 정리 (점멸)", canCross: false, caution: true  },
  permissiveclearance:       { code: "permissive-clearance",        color: "flashing", kind: "보행 정리 (점멸)", canCross: false, caution: true  },
  stopandremain:             { code: "stop-And-Remain",             color: "red",      kind: "정지 (적색)",      canCross: false, caution: false },
  dark:                      { code: "dark",                        color: "dark",     kind: "신호 정보 없음",   canCross: false, caution: true  },
};

// 식별 안 되는 값(undefined 포함)은 dark로 처리 → code는 항상 위 6개 중 하나.
const FALLBACK: SignalType = TABLE.dark;
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 원본 상태 문자열 → 종류 식별 */
export function interpretSignal(statNm?: string | null): SignalType {
  if (!statNm) return FALLBACK;
  return TABLE[normalize(statNm)] ?? FALLBACK;
}

/** 매칭된 DirSignal에서 바로 종류 뽑기 (label = 원본 상태 문자열) */
export function interpretDirSignal(dir?: DirSignal): SignalType {
  return interpretSignal(dir?.label);
}

/** 지도 라벨용 표시 문자열 (예: "🟢 보호 보행 녹색 · 17초") */
export function formatSignalType(type: SignalType, remainingSec?: number): string {
  const dot: Record<LightColor, string> = { red: "🔴", green: "🟢", flashing: "🟡", dark: "⚪" };
  const sec = typeof remainingSec === "number" && remainingSec >= 0 ? ` · ${remainingSec}초` : "";
  return `${dot[type.color]} ${type.kind}${sec}`;
}