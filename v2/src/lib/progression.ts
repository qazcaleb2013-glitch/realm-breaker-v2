import { liftOf, type Lift } from "@/lib/analytics";

/**
 * 每週推進「區間」（百分比，由教練設定，每位學員各自一組）。
 * 以上週「實際做的平均重量」為基準：建議區間 = 平均 ×（1 + 下限%）～ 平均 ×（1 + 上限%）。
 * 上週沒有紀錄（沒做或沒記）時，改用上週課表區間的中點當基準。
 * 教練只設定「重量區間」（下限～上限），學員在區間內自己選。
 * 系統不替教練決定加多少：複製上一週時重量區間維持不變，
 * 只在排課頁旁邊顯示建議區間，由教練決定要不要套用。學員看不到這組數字。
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
/** 四捨五入到重量級距。沒給級距時用 1.25 kg；有學員設定時傳學員的級距（見 load-step）。 */
export const roundPlate = (kg: number, step: number = PLATE) => Math.round(Math.round(kg / step) * step * 100) / 100;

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

/** 把一段重量區間整個乘上 (1 + 百分比)，下限與上限各自四捨五入到級距。 */
export function scaleRange(min: number, max: number, pct: number, step?: number): { min: number; max: number } {
  return { min: roundPlate(min * (1 + pct / 100), step), max: roundPlate(max * (1 + pct / 100), step) };
}

/** 以基準重量（上週平均）和百分比區間算出建議的重量區間，各自四捨五入到級距。 */
export function suggestRange(baseKg: number, pct: [number, number], step?: number): { min: number; max: number } {
  return { min: roundPlate(baseKg * (1 + pct[0] / 100), step), max: roundPlate(baseKg * (1 + pct[1] / 100), step) };
}

/** Top set 回拉組的建議重量：Top set 實際重量 × 百分比，四捨五入到級距。 */
export function backoffKg(topKg: number, pct: number, step?: number): number {
  return roundPlate(topKg * (pct / 100), step);
}

/** 區間的中點（四捨五入到級距），系統內部當作預設起始重量。 */
export function midpoint(min: number, max: number, step?: number): number {
  return roundPlate((min + max) / 2, step);
}
