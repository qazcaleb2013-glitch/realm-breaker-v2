const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * 重量按 ＋／− 一次一個級距，並對齊級距的整數倍：
 * 已經在級距上就直接加減；不在（例如 118.75 搭配 2.5）就先走到上一個／下一個整數倍，
 * 避免出現 121.25 這種怪數字。不會低於 0。
 */
export function bumpLoad(value: number, dir: 1 | -1, step: number): number {
  const n = Number.isFinite(value) ? value : 0;
  const q = n / step;
  const onGrid = Math.abs(q - Math.round(q)) < 1e-6;
  const next = onGrid ? n + dir * step : (dir > 0 ? Math.ceil(q) : Math.floor(q)) * step;
  return Math.max(0, r2(next));
}

/** 教練可以替學員選的重量級距（kg）。 */
export const LOAD_STEP_OPTIONS = [0.5, 1, 1.25, 2.5, 5] as const;
/** 沒有設定時的級距：跟學員端加減按鈕的預設一樣 */
export const DEFAULT_LOAD_STEP = 2.5;
export type StepLift = "squat" | "bench" | "deadlift";
type StepOwner = { loadSteps?: Partial<Record<"default" | StepLift, number>> } | null | undefined;

const validStep = (v: unknown): v is number => typeof v === "number" && (LOAD_STEP_OPTIONS as readonly number[]).includes(v);

/** 這位學員這個動作的級距：先看這一項另外設的，再看學員的預設，都沒有就用 2.5 kg。lift 是 null（輔助項）用學員的預設。 */
export function loadStepFor(student: StepOwner, lift: StepLift | null): number {
  const s = student?.loadSteps ?? {};
  if (lift && validStep(s[lift])) return s[lift] as number;
  return validStep(s.default) ? s.default : DEFAULT_LOAD_STEP;
}

/** 取到級距的整數倍（四捨五入）。 */
export function roundToStep(kg: number, step: number): number {
  if (!(step > 0)) return kg;
  return r2(Math.round(kg / step) * step);
}

/** 檢查教練送來的級距設定；不合法回傳 null。 */
export function normalizeLoadSteps(raw: unknown): Partial<Record<"default" | StepLift, number>> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Partial<Record<"default" | StepLift, number>> = {};
  for (const k of ["default", "squat", "bench", "deadlift"] as const) {
    const v = (raw as Record<string, unknown>)[k];
    if (v === undefined || v === null) continue;
    if (!validStep(Number(v))) return null;
    out[k] = Number(v);
  }
  return out;
}
