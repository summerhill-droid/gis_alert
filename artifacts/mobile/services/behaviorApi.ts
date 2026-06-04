import type { Behavior } from "@/services/alertLogic";

export const BEHAVIOR_API_BASE_URL =
  "https://web-production-856f9.up.railway.app";

export const BEHAVIOR_PREDICT_URL = `${BEHAVIOR_API_BASE_URL}/predict/window`;

export type BehaviorApiResult = {
  behavior: Behavior;
  raw: unknown;
};

export type BehaviorWindowPayload = {
  ax: number[];
  ay: number[];
  az: number[];

  gx: number[];
  gy: number[];
  gz: number[];

  pitch: number[];

  lux: number[];

  // 하윤이 API가 요구하는 걸로 보이는 필드명
  steps: number[];

  // 혹시 기존 코드/모델에서 step_count를 쓰는 경우 대비
  step_count?: number[];

  pressure?: number[];
};

function normalizeBehavior(value: unknown): Behavior {
  const raw = String(value ?? "").toLowerCase().trim();

  if (raw.includes("baseline")) return "Baseline";
  if (raw.includes("navigation")) return "Navigation";
  if (raw.includes("typing")) return "Typing";
  if (raw.includes("watching")) return "Watching";

  if (raw === "0") return "Baseline";
  if (raw === "1") return "Navigation";
  if (raw === "2") return "Typing";
  if (raw === "3") return "Watching";

  return "Baseline";
}

function extractPrediction(json: any): unknown {
  return (
    json?.prediction ??
    json?.behavior ??
    json?.label ??
    json?.class ??
    json?.class_name ??
    json?.result ??
    json?.predicted_class
  );
}

export function makeMockWindowPayload(): BehaviorWindowPayload {
  const n = 60;

  return {
    ax: Array.from({ length: n }, () => 0),
    ay: Array.from({ length: n }, () => 0),
    az: Array.from({ length: n }, () => 9.8),

    gx: Array.from({ length: n }, () => 0),
    gy: Array.from({ length: n }, () => 0),
    gz: Array.from({ length: n }, () => 0),

    pitch: Array.from({ length: n }, () => 20),

    lux: Array.from({ length: n }, () => 300),

    steps: Array.from({ length: n }, () => 0),

    // 혹시 API 내부에서 step_count도 쓰는 경우 대비
    step_count: Array.from({ length: n }, () => 0),

    pressure: Array.from({ length: n }, () => 1013),
  };
}

export async function predictBehaviorFromWindow(
  payload: BehaviorWindowPayload,
): Promise<BehaviorApiResult> {
  console.log("[BehaviorAPI] request payload keys:", Object.keys(payload));
  console.log("[BehaviorAPI] lux sample:", payload.lux?.slice(0, 5));

  const res = await fetch(BEHAVIOR_PREDICT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();

  let json: any = null;

  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Behavior API returned non-JSON response: ${text}`);
  }

  if (!res.ok) {
    throw new Error(
      `Behavior API error ${res.status}: ${JSON.stringify(json)}`,
    );
  }

  const predicted = extractPrediction(json);

  return {
    behavior: normalizeBehavior(predicted),
    raw: json,
  };
}