import { liftOf, type Lift } from "@/lib/analytics";

/**
 * 每週推進「區間」（百分比，由教練設定，每位學員各自一組）。
 * 以上週的重量為基準：參考重量 = 上週重量 ×（1 + 百分比）。
 * 系統不替教練決定加多少：複製上一週時主項重量維持不變，
 * 只在排課頁旁邊顯示參考範圍。學員看不到這組數字。
 * 負數可以用來表示減載（例如 −10%）。
 */
export interface Progression {
  /** 主項每週調整的範圍 [下限%, 上限%] */
  stepRangePct: Record<Lift, [number, number]>;
}

export const PCT_LIMIT = 50;

export const DEFAULT_PROGRESSION: Progression = {
  stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] },
};

const PLATE = 1.25;
export const roundPlate = (kg: number) => Math.round(kg / PLATE) * PLATE;

/** 舊資料（固定 kg 步進）或格式不對時，退回預設區間。 */
export function normalizeProgression(raw: unknown): Progression {
  const r = (raw as { stepRangePct?: Record<string, unknown> } | null | undefined)?.stepRangePct;
  if (!r) return DEFAULT_PROGRESSION;
  const out = {} as Progression["stepRangePct"];
  for (const k of ["squat", "bench", "deadlift"] as Lift[]) {
    const v = r[k];
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== "number" || typeof v[1] !== "number" || v[0] > v[1]) {
      return DEFAULT_PROGRESSION;
    }
    out[k] = [v[0], v[1]];
  }
  return { stepRangePct: out };
}

/** 這個動作適用的推進區間（%）；只有主項、而且是蹲／臥／硬本體才有。 */
export function stepRangeFor(exercise: string, isMain: boolean, p: Progression): [number, number] | null {
  if (!isMain) return null;
  const lift = liftOf(exercise);
  return lift ? p.stepRangePct[lift] : null;
}

/** 上週重量 ×（1 + 百分比），得到這週的參考範圍（四捨五入到 1.25 kg）。 */
export function suggestedRange(prevKg: number, rangePct: [number, number]): { min: number; max: number } {
  const at = (pct: number) => roundPlate(prevKg * (1 + pct / 100));
  return { min: at(rangePct[0]), max: at(rangePct[1]) };
}
