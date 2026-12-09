import { weeklyProgress, type Lift, type WeekPoint } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import type { Database } from "@/lib/types";

/** 跟過去的自己比：只看自己，不和別人比。 */
export const AGO = [{ key: "m1", label: "1 個月前", weeks: 4 }, { key: "m3", label: "3 個月前", weeks: 13 }, { key: "m12", label: "1 年前", weeks: 52 }] as const;
export type AgoKey = (typeof AGO)[number]["key"];
const LIFTS: Lift[] = ["squat", "bench", "deadlift"];
/** 「當時的水準」= 那一週往前 4 週內，每週估計 1RM 的最高值（單週數字太跳）。 */
const WINDOW = 4;

export interface CompareRow { key: Lift | "total"; now: number | null; ago: Record<AgoKey, number | null> }
export interface SelfCompare {
  rows: CompareRow[];
  prs30: number; prsAll: number;
  /** 近 30 天有記錄正式組的天數 */
  sessions30: number;
  /** 連續有訓練的週數（算到本週或上週） */
  streakWeeks: number;
  recentPrs: { exercise: string; reps: number; kg: number; prevKg: number; date: string }[];
}

export function levelAt(weeks: WeekPoint[], lift: Lift, week: string): number | null {
  const from = addDays(week, -7 * (WINDOW - 1));
  let best: number | null = null;
  for (const w of weeks) if (w.week >= from && w.week <= week && w[lift] !== null && (best === null || (w[lift] as number) > best)) best = w[lift];
  return best;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function selfCompare(db: Database, studentId: string, today: string): SelfCompare {
  const weeks = weeklyProgress(db, studentId).sort((a, b) => a.week.localeCompare(b.week));
  const now = weekStart(today);
  const at = (week: string) => {
    const v = Object.fromEntries(LIFTS.map((l) => [l, levelAt(weeks, l, week)])) as Record<Lift, number | null>;
    const total = LIFTS.every((l) => v[l] !== null) ? r1(LIFTS.reduce((a, l) => a + (v[l] as number), 0)) : null;
    return { ...v, total };
  };
  const cur = at(now);
  const past = Object.fromEntries(AGO.map((a) => [a.key, at(addDays(now, -7 * a.weeks))])) as Record<AgoKey, ReturnType<typeof at>>;
  const rows: CompareRow[] = ([...LIFTS, "total"] as const).map((k) => ({
    key: k, now: cur[k], ago: Object.fromEntries(AGO.map((a) => [a.key, past[a.key][k]])) as Record<AgoKey, number | null>,
  }));

  const since = addDays(today, -29);
  const prs = (db.prs ?? []).filter((p) => p.studentId === studentId).sort((a, b) => b.at.localeCompare(a.at));
  // 有記錄正式組的日子（不管有沒有按「完成這天」）
  const sessions30 = new Set(db.sets.filter((s) => s.studentId === studentId && s.isWorking && s.at.slice(0, 10) >= since && s.at.slice(0, 10) <= today).map((s) => s.at.slice(0, 10))).size;

  const trained = new Set(weeks.filter((w) => w.workingSets > 0).map((w) => w.week));
  let streakWeeks = 0;
  let w = trained.has(now) ? now : addDays(now, -7);
  while (trained.has(w)) { streakWeeks++; w = addDays(w, -7); }

  return {
    rows,
    prs30: prs.filter((p) => p.at.slice(0, 10) >= since).length,
    prsAll: prs.length,
    sessions30,
    streakWeeks,
    recentPrs: prs.slice(0, 3).map((p) => ({ exercise: p.exercise, reps: p.reps, kg: p.kg, prevKg: p.prevKg, date: p.at.slice(0, 10) })),
  };
}
