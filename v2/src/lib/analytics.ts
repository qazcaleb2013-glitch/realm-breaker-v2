import { weekStart } from "@/lib/dates";
import { weekLabelOf } from "@/lib/program";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { studentE1rm } from "@/lib/rpe-table";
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

/** e1RM = 重量 ×（1 +（次數 + 保留次數）/ 30）。保留次數 = 10 − RPE。超過 12 次或 RPE 為 0（低於 4 / 極輕鬆）不估。 */
export function e1rm(loadKg: number, reps: number, rpe: number): number | null {
  if (!(loadKg > 0) || reps < 1 || reps > 12 || !(rpe > 0)) return null;
  const reserve = Math.max(0, 10 - rpe);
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
  const lib = libraryFor(db, studentId);
  const est1rm = studentE1rm(db, studentId);
  const toComp = memoCompetitionKg(lib);
  // 先建索引（同 id 取第一筆，和 find 一致），不要每組都掃整張處方／課表。
  const rxById = new Map<string, (typeof db.prescriptions)[number]>();
  for (const p of db.prescriptions) if (!rxById.has(p.id)) rxById.set(p.id, p);
  const dayById = new Map<string, (typeof db.days)[number]>();
  for (const d of db.days) if (!dayById.has(d.id)) dayById.set(d.id, d);
  const labels = new Map<string, string>();
  for (const set of db.sets) {
    if (set.studentId !== studentId || !set.isWorking) continue;
    const rx = rxById.get(set.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const key = weekStart(day.date);
    let label = labels.get(key);
    if (label === undefined) { label = weekLabelOf(db, studentId, key) ?? ""; labels.set(key, label); }
    const point = weeks.get(key) ?? { week: key, label, squat: null, bench: null, deadlift: null, tonnageKg: 0, workingSets: 0 };
    point.tonnageKg += set.loadKg * set.reps;
    point.workingSets += 1;
    // 變化式（高槓、SSB、窄推…）依動作庫比例折回比賽動作；不在庫裡的本體動作直接算；替代動作不算
    const conv = set.substitute ? null : toComp(rx.exercise, set.loadKg);
    const lift = set.substitute ? null : conv?.lift ?? liftOf(rx.exercise);
    // 三大項用這位學員的個人 RPE 表估（跟建議重量、今日 1RM 同一套）；RPE 0（低於 4 / 極輕鬆）排除於 e1RM
    const est = lift && set.rpe > 0 ? est1rm.byLift(lift, conv ? conv.kg : set.loadKg, set.reps, set.rpe) : null;
    if (lift && est !== null && (point[lift] === null || est > (point[lift] as number))) point[lift] = est;
    weeks.set(key, point);
  }
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
}
