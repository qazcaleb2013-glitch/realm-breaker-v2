import type { WeekPoint } from "@/lib/analytics";
import { ATTEMPT_LIFTS, type AttemptLift } from "@/lib/attempts";
import type { Competition } from "@/lib/types";

export interface GoalProgress { lifts: { lift: AttemptLift; current: number | null; goal: number }[]; current: number; goal: number; pct: number }

/** 目前估計（最近 4 個有紀錄週的最佳 e1RM）對比比賽目標。沒設目標回傳 null。 */
export function goalProgress(c: Competition, weeks: WeekPoint[]): GoalProgress | null {
  const recent = weeks.slice(-4);
  const lifts = ATTEMPT_LIFTS.filter((l) => c.goal?.[l]).map((lift) => {
    const best = Math.max(0, ...recent.map((w) => w[lift] ?? 0));
    return { lift, current: best ? Math.round(best * 2) / 2 : null, goal: c.goal![lift]! };
  });
  if (!lifts.length) return null;
  const goal = lifts.reduce((a, l) => a + l.goal, 0);
  const current = Math.round(lifts.reduce((a, l) => a + (l.current ?? 0), 0) * 2) / 2;
  return { lifts, current, goal, pct: Math.min(100, Math.round((current / goal) * 1000) / 10) };
}
