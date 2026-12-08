import type { Competition, CompetitionResult, Database } from "@/lib/types";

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

export interface BoardRow {
  id: string; name: string; sex: "M" | "F"; sexSet: boolean;
  bodyweightKg: number | null; squat: number; bench: number; deadlift: number; total: number;
  dots: number | null; score: number | null;
  /** 這個分數是哪一場比賽的成績 */
  meet: { name: string; date: string } | null;
}

/** 一場比賽算不算有效總和：三項都至少有一把成功，且有過磅體重。 */
export function validResult(c: Pick<Competition, "result">): c is { result: CompetitionResult } {
  const r = c.result;
  return !!r && r.squat > 0 && r.bench > 0 && r.deadlift > 0 && r.bodyweightKg > 0;
}

/**
 * 只用比賽成績：每位學員所有比賽裡，分數最高的一場（三項都有成功、有過磅體重）。
 * 沒有登錄比賽成績的學員不排名。不用訓練中的估計 1RM。
 */
export function leaderboard(db: Database, coachId: string, formula: Formula = "dots"): BoardRow[] {
  return db.students.filter((s) => s.coachId === coachId && s.active).map((s): BoardRow => {
    const sex = s.sex ?? "M";
    const scoreOf = (r: CompetitionResult) => (formula === "gl" ? ipfGl : dots)(r.squat + r.bench + r.deadlift, r.bodyweightKg, sex);
    let best: { c: Competition; r: CompetitionResult; score: number } | null = null;
    for (const c of db.competitions ?? []) {
      if (c.studentId !== s.id || !validResult(c)) continue;
      const score = scoreOf(c.result);
      if (!best || score > best.score) best = { c, r: c.result, score };
    }
    const r = best?.r;
    const total = r ? Math.round((r.squat + r.bench + r.deadlift) * 10) / 10 : 0;
    return {
      id: s.id, name: s.name, sex, sexSet: !!s.sex,
      bodyweightKg: r?.bodyweightKg ?? null, squat: r?.squat ?? 0, bench: r?.bench ?? 0, deadlift: r?.deadlift ?? 0, total,
      dots: r ? dots(total, r.bodyweightKg, sex) : null, score: best?.score ?? null,
      meet: best ? { name: best.c.name, date: best.c.date } : null,
    };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, "zh-Hant"));
}
