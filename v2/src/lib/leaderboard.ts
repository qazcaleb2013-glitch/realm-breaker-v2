import { weeklyProgress } from "@/lib/analytics";
import type { Database } from "@/lib/types";

const COEF = {
  M: [-0.000001093, 0.0007391293, -0.1918759221, 24.0900756, -307.75076],
  F: [-0.0000010706, 0.0005158568, -0.1126655495, 13.6175032, -57.96288],
} as const;

/** DOTS 分數：總和 × 500 / 依體重的多項式。 */
export function dots(totalKg: number, bodyweightKg: number, sex: "M" | "F"): number {
  const bw = Math.min(sex === "M" ? 210 : 150, Math.max(40, bodyweightKg));
  const [a, b, c, d, e] = COEF[sex];
  const den = a * bw ** 4 + b * bw ** 3 + c * bw ** 2 + d * bw + e;
  return Math.round(((totalKg * 500) / den) * 10) / 10;
}

/** IPF GL（傳統無裝備健力）：總和 × 100 / (A − B·e^(−C·體重)) */
const GL = { M: [1199.72839, 1025.18162, 0.00921], F: [610.32796, 1045.59282, 0.03048] } as const;
export function ipfGl(totalKg: number, bodyweightKg: number, sex: "M" | "F"): number {
  const [a, b, c] = GL[sex];
  return Math.round(((totalKg * 100) / (a - b * Math.exp(-c * Math.max(35, bodyweightKg)))) * 100) / 100;
}
export type Formula = "dots" | "gl";

export interface BoardRow { id: string; name: string; sex: "M" | "F"; sexSet: boolean; bodyweightKg: number | null; squat: number; bench: number; deadlift: number; total: number; dots: number | null; score: number | null }

/** 最近 4 個有紀錄週的最佳估計 1RM 總和 × 最近體重 → DOTS。三項缺一就不排名。 */
export function leaderboard(db: Database, coachId: string, formula: Formula = "dots"): BoardRow[] {
  return db.students.filter((s) => s.coachId === coachId && s.active).map((s): BoardRow => {
    const recent = weeklyProgress(db, s.id).slice(-4);
    const best = (k: "squat" | "bench" | "deadlift") => Math.max(0, ...recent.map((w) => w[k] ?? 0));
    const squat = best("squat"), bench = best("bench"), deadlift = best("deadlift");
    const bw = db.readiness.filter((r) => r.studentId === s.id && r.bodyweightKg !== null).sort((a, b) => b.date.localeCompare(a.date))[0]?.bodyweightKg ?? null;
    const total = Math.round((squat + bench + deadlift) * 10) / 10;
    const sex = s.sex ?? "M";
    const ok = squat && bench && deadlift && bw;
    const score = ok ? (formula === "gl" ? ipfGl(total, bw, sex) : dots(total, bw, sex)) : null;
    return { id: s.id, name: s.name, sex, sexSet: !!s.sex, bodyweightKg: bw, squat, bench, deadlift, total, dots: ok ? dots(total, bw, sex) : null, score };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, "zh-Hant"));
}
