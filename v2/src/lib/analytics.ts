import { weekStart } from "@/lib/dates";
import { weekLabelOf } from "@/lib/program";
import type { Database } from "@/lib/types";

export type Lift = "squat" | "bench" | "deadlift";
export const LIFT_LABEL: Record<Lift, string> = { squat: "蹲舉", bench: "臥推", deadlift: "硬舉" };

const KEYS: [Lift, string[]][] = [
  ["bench", ["臥推", "賽推", "窄推"]],
  ["deadlift", ["硬舉", "硬拉"]],
  ["squat", ["蹲"]],
];
const EXCLUDE = ["羅馬尼亞", "直腿", "腿推"];

/** 只有三大項本體進進度曲線，輔助與變化式不算。 */
export function liftOf(exercise: string): Lift | null {
  if (EXCLUDE.some((k) => exercise.includes(k))) return null;
  if (/^(前蹲|高槓|暫停|安全槓)/.test(exercise)) return null;
  for (const [lift, keys] of KEYS) if (keys.some((k) => exercise.includes(k))) return lift;
  return null;
}

/** e1RM = 重量 ×（1 +（次數 + 保留次數）/ 30）。保留次數 = 10 − RPE。超過 12 次不估。 */
export function e1rm(loadKg: number, reps: number, rpe: number): number | null {
  if (!(loadKg > 0) || reps < 1 || reps > 12) return null;
  const reserve = rpe > 0 ? Math.max(0, 10 - rpe) : 0;
  const total = reps + reserve;
  if (total <= 1) return Math.round(loadKg * 10) / 10;
  return Math.round(loadKg * (1 + total / 30) * 10) / 10;
}

export interface WeekPoint {
  week: string;
  /** 顯示用：「W6」；不在週期內就是空字串 */
  label: string;
  squat: number | null;
  bench: number | null;
  deadlift: number | null;
  tonnageKg: number;
  workingSets: number;
}

export function weeklyProgress(db: Database, studentId: string): WeekPoint[] {
  const weeks = new Map<string, WeekPoint>();
  for (const set of db.sets) {
    if (set.studentId !== studentId || !set.isWorking) continue;
    const rx = db.prescriptions.find((p) => p.id === set.prescriptionId);
    const day = rx && db.days.find((d) => d.id === rx.dayId);
    if (!rx || !day) continue;
    const key = weekStart(day.date);
    const point = weeks.get(key) ?? { week: key, label: weekLabelOf(db, studentId, key) ?? "", squat: null, bench: null, deadlift: null, tonnageKg: 0, workingSets: 0 };
    point.tonnageKg += set.loadKg * set.reps;
    point.workingSets += 1;
    const lift = liftOf(rx.exercise);
    const est = lift ? e1rm(set.loadKg, set.reps, set.rpe) : null;
    if (lift && est !== null && (point[lift] === null || est > (point[lift] as number))) point[lift] = est;
    weeks.set(key, point);
  }
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
}
