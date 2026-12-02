import { liftOf, type Lift } from "@/lib/analytics";

/**
 * 每週推進「區間」（由教練設定，每位學員各自一組）。
 * 系統不替教練決定加多少：複製上一週時主項重量維持不變，
 * 只在排課頁旁邊顯示「上週重量 + 區間」當作參考。
 * 學員看不到這組數字，只看到教練排給他的強度區間。
 */
export interface Progression {
  /** 主項每週可加重的範圍 [下限, 上限]（kg） */
  stepRangeKg: Record<Lift, [number, number]>;
}

export const DEFAULT_PROGRESSION: Progression = {
  stepRangeKg: { squat: [0, 2.5], bench: [0, 1.25], deadlift: [0, 2.5] },
};

const PLATE = 1.25;
export const roundPlate = (kg: number) => Math.round(kg / PLATE) * PLATE;

/** 舊資料（固定步進）或格式不對時，退回預設區間。 */
export function normalizeProgression(raw: unknown): Progression {
  const r = (raw as { stepRangeKg?: Record<string, unknown> } | null | undefined)?.stepRangeKg;
  if (!r) return DEFAULT_PROGRESSION;
  const out = {} as Progression["stepRangeKg"];
  for (const k of ["squat", "bench", "deadlift"] as Lift[]) {
    const v = r[k];
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== "number" || typeof v[1] !== "number" || v[0] > v[1]) {
      return DEFAULT_PROGRESSION;
    }
    out[k] = [v[0], v[1]];
  }
  return { stepRangeKg: out };
}

/** 這個動作適用的推進區間；只有主項、而且是蹲／臥／硬本體才有。 */
export function stepRangeFor(exercise: string, isMain: boolean, p: Progression): [number, number] | null {
  if (!isMain) return null;
  const lift = liftOf(exercise);
  return lift ? p.stepRangeKg[lift] : null;
}

/** 上週重量加上區間，得到這週的參考範圍（四捨五入到 1.25 kg）。 */
export function suggestedRange(prevKg: number, range: [number, number]): { min: number; max: number } {
  return { min: roundPlate(prevKg + range[0]), max: roundPlate(prevKg + range[1]) };
}
