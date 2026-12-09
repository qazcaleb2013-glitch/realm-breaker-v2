import type { WeekPoint } from "@/lib/analytics";
import { round25 } from "@/lib/weight-adjust";

export const ATTEMPT_LIFTS = ["squat", "bench", "deadlift"] as const;
export type AttemptLift = (typeof ATTEMPT_LIFTS)[number];
export const LIFT_NAME: Record<AttemptLift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };
export const ATTEMPT_PCTS = [0.9, 0.96, 1] as const;

/** 最近 4 個有紀錄的週裡最好的 e1RM × 90% / 96% / 100%，取 2.5 的倍數。沒資料就 null。 */
export function suggestAttempts(weeks: WeekPoint[]): Record<AttemptLift, number[] | null> {
  const recent = weeks.slice(-4);
  const out = {} as Record<AttemptLift, number[] | null>;
  for (const lift of ATTEMPT_LIFTS) {
    const best = Math.max(0, ...recent.map((w) => w[lift] ?? 0));
    out[lift] = best > 0 ? ATTEMPT_PCTS.map((p) => round25(best * p)) : null;
  }
  return out;
}

/** 解析三把重量：必須是 3 個 0–500 的數字，否則 undefined。 */
export function parseThree(v: unknown): number[] | undefined {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const n = v.map(Number);
  return n.every((x) => Number.isFinite(x) && x >= 0 && x <= 500) ? n : undefined;
}
