/**
 * 疲勞百分比量表：每項（深蹲／臥推／硬舉）各一張「次數 × RPE → %1RM」對照表。
 * 力竭次數 f = 次數 + (10 − RPE)；各項用自己的 %1RM–力竭次數曲線（與 e1RM 估算同一組公式）。
 * 個人化：chartOffset（百分點）。正數＝這位學員在同樣次數、同樣 RPE 下能用更高的 %。
 */
import type { MainLift } from "@/lib/domain";

export const CHART_RPES = [6, 7, 8, 9, 10] as const;
export const CHART_REPS = [1, 2, 3, 4, 5, 6, 8, 10, 12] as const;

/** 力竭次數 f 對應的 %1RM（0–1）。f ≤ 1 就是 100%。 */
export function pctAtFailureReps(lift: MainLift, f: number): number {
  if (!(f > 1)) return 1;
  const value =
    lift === "squat"
      ? 1 / (1 + 0.025 * f)
      : lift === "deadlift"
        ? (48.8 + 53.8 * Math.exp(-0.075 * f)) / 100
        : 1 / (1 + f / 30);
  return Math.min(1, value);
}

/** 反推：這個 % 對應的力竭次數（曲線是遞減的，用二分法）。 */
function failureRepsAtPct(lift: MainLift, pct: number): number {
  if (pct >= 1) return 1;
  let lo = 1;
  let hi = 40;
  if (pctAtFailureReps(lift, hi) > pct) return hi;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (pctAtFailureReps(lift, mid) > pct) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** 表上一格：這個次數、這個 RPE，這位學員的 %1RM（0–100，含個人修正）。 */
export function chartPct(lift: MainLift, reps: number, rpe: number, offsetPts = 0): number {
  const f = reps + (10 - rpe);
  return round1(Math.min(100, Math.max(30, pctAtFailureReps(lift, f) * 100 + offsetPts)));
}

export function chartTable(lift: MainLift, offsetPts = 0): { reps: number; cells: { rpe: number; pct: number }[] }[] {
  return CHART_REPS.map((reps) => ({ reps, cells: CHART_RPES.map((rpe) => ({ rpe, pct: chartPct(lift, reps, rpe, offsetPts) })) }));
}

/** 處方用：給 1RM、次數、目標 RPE → 建議重量（四捨五入到 1.25 kg）。 */
export function loadForTarget(lift: MainLift, e1rmKg: number, reps: number, rpe: number, offsetPts = 0): number {
  return Math.round(((e1rmKg * chartPct(lift, reps, rpe, offsetPts)) / 100) / 1.25) * 1.25;
}

/** 一組做完：實際用了幾 %、表上預期幾 %、對照表推出來的 RPE。 */
export function fatigueOfSet(lift: MainLift, e1rmKg: number, loadKg: number, reps: number, rpe: number, offsetPts = 0) {
  const usedPct = round1((loadKg / e1rmKg) * 100);
  const expectedPct = chartPct(lift, reps, rpe, offsetPts);
  const f = failureRepsAtPct(lift, (usedPct - offsetPts) / 100);
  const chartRpe = Math.round(Math.min(10, Math.max(5, 10 - (f - reps))) * 2) / 2;
  return { usedPct, expectedPct, gapPts: round1(usedPct - expectedPct), chartRpe };
}

export interface ChartFit {
  n: number;
  /** 實際 % − 表上 %（offset 0）的中位數，單位百分點 */
  medianGapPts: number | null;
}

/** 有可靠 1RM 當錨點時，看這位學員的正式組平均落在表上哪裡。 */
export function fitChart(lift: MainLift, anchorKg: number, sets: { loadKg: number; reps: number; rpe: number }[]): ChartFit {
  const gaps = sets
    .filter((set) => set.loadKg > 0 && set.reps >= 1 && set.reps <= 12 && set.rpe >= 6)
    .map((set) => (set.loadKg / anchorKg) * 100 - chartPct(lift, set.reps, set.rpe, 0))
    .sort((a, b) => a - b);
  if (!gaps.length) return { n: 0, medianGapPts: null };
  const mid = Math.floor(gaps.length / 2);
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return { n: gaps.length, medianGapPts: round1(median) };
}
