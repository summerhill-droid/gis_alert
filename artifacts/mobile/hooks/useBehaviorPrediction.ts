import { useEffect, useState } from "react";

import type { Behavior } from "@/services/alertLogic";

// 지금 테스트할 행동값을 여기서 바꾸면 됨
// "Baseline" | "Navigation" | "Typing" | "Watching"
const DEFAULT_BEHAVIOR: Behavior = "Typing";

// 나중에 하윤이 Railway API 주소 생기면 여기에 넣기
// 예: "https://xxxx.up.railway.app/predict/window"
const ML_API_URL = "";

function normalizeBehavior(value: unknown): Behavior {
  const raw = String(value ?? "").toLowerCase();

  if (raw.includes("navigation")) return "Navigation";
  if (raw.includes("typing")) return "Typing";
  if (raw.includes("watching")) return "Watching";
  if (raw.includes("baseline")) return "Baseline";

  return DEFAULT_BEHAVIOR;
}

export function useBehaviorPrediction(): Behavior {
  const [behavior, setBehavior] = useState<Behavior>(DEFAULT_BEHAVIOR);

  useEffect(() => {
    // API 주소가 없으면 임시값 사용
    if (!ML_API_URL) {
      setBehavior(DEFAULT_BEHAVIOR);
      return;
    }

    let cancelled = false;

    async function fetchPrediction() {
      try {
        const res = await fetch(ML_API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },

          // 지금은 센서 feature 연결 전이므로 빈 배열
          // 나중에 2초 window feature가 생기면 여기에 넣으면 됨
          body: JSON.stringify({
            features: [],
          }),
        });

        if (!res.ok) {
          throw new Error(`ML API error: ${res.status}`);
        }

        const json = await res.json();

        // 하윤이 API 응답 키가 prediction 또는 behavior 중 하나라고 가정
        const predicted = json.prediction ?? json.behavior ?? json.label;

        if (!cancelled) {
          setBehavior(normalizeBehavior(predicted));
        }
      } catch (e) {
        console.log("[BehaviorPrediction] fallback:", e);
        if (!cancelled) {
          setBehavior(DEFAULT_BEHAVIOR);
        }
      }
    }

    fetchPrediction();
    const id = setInterval(fetchPrediction, 3000);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return behavior;
}