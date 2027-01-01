import type { Readiness } from "@/lib/types";

export const READINESS_FIELDS = {
  sleepHours: { label: "睡眠（小時）", min: 0, max: 16, step: 0.25, hint: "昨晚總睡眠時數" },
  hrv: { label: "HRV（ms）", min: 5, max: 300, step: 1, hint: "晨起量測，每天同條件" },
  restingHr: { label: "靜態心跳（bpm）", min: 30, max: 120, step: 1, hint: "起床後躺著或坐著量" },
  gripKg: { label: "握力（kg）", min: 0, max: 150, step: 0.5, hint: "慣用手，每次同一台儀器" },
  steps: { label: "步數", min: 0, max: 100000, step: 1, hint: "今天累積步數（手機或手環）" },
  bodyweightKg: { label: "體重（kg）", min: 20, max: 400, step: 0.1, hint: "晨起空腹" },
  waistCm: { label: "腰圍（cm）", min: 40, max: 200, step: 0.1, hint: "晨起空腹，每次量同一個位置" },
  proteinG: { label: "蛋白質（g）", min: 0, max: 600, step: 1, hint: "今天攝取總量" },
  carbsG: { label: "碳水（g）", min: 0, max: 1500, step: 1, hint: "今天攝取總量" },
} as const;

/** 「體重控制」這一組欄位（表單與表格分開顯示） */
export const BODY_CONTROL_KEYS = ["bodyweightKg", "waistCm", "proteinG", "carbsG"] as const;

export const SUBJECTIVE_FIELDS = {
  soreness: { label: "痠痛", hint: "1 幾乎沒有 · 5 很痠" },
  stress: { label: "壓力", hint: "1 很輕鬆 · 5 很大" },
  mood: { label: "心情", hint: "1 很低落 · 5 很好" },
  bodyFeel: { label: "體感", hint: "1 很差 · 5 很好" },
} as const;

type NumericKey = keyof typeof READINESS_FIELDS;
type ScaleKey = keyof typeof SUBJECTIVE_FIELDS;

/** 空字串、null、undefined 都視為「沒填」。格式錯誤回傳錯誤訊息。 */
function parseNumber(raw: unknown, min: number, max: number, label: string): { value: number | null; error?: string } {
  if (raw === null || raw === undefined || raw === "") return { value: null };
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return { value: null, error: `${label} 需要是數字` };
  if (n < min || n > max) return { value: null, error: `${label} 需在 ${min} 至 ${max} 之間` };
  return { value: Math.round(n * 100) / 100 };
}

export interface ReadinessInput {
  sleepHours: number | null; hrv: number | null; restingHr: number | null; gripKg: number | null; steps: number | null; bodyweightKg: number | null;
  waistCm: number | null; proteinG: number | null; carbsG: number | null;
  soreness: number | null; stress: number | null; mood: number | null; bodyFeel: number | null;
}

/** 解析使用者送來的狀態資料。全部欄位都可以留空；至少要填一項，才算有效紀錄。 */
export function parseReadiness(body: Record<string, unknown>): { value?: ReadinessInput; errors: string[] } {
  const errors: string[] = [];
  const value = {} as ReadinessInput;
  (Object.keys(READINESS_FIELDS) as NumericKey[]).forEach((k) => {
    const f = READINESS_FIELDS[k];
    const r = parseNumber(body[k], f.min, f.max, f.label);
    if (r.error) errors.push(r.error);
    value[k] = r.value;
  });
  (Object.keys(SUBJECTIVE_FIELDS) as ScaleKey[]).forEach((k) => {
    const r = parseNumber(body[k], 1, 5, SUBJECTIVE_FIELDS[k].label);
    if (r.error) errors.push(r.error);
    else if (r.value !== null && !Number.isInteger(r.value)) errors.push(`${SUBJECTIVE_FIELDS[k].label} 需是整數 1 至 5`);
    value[k] = r.value;
  });
  if (value.steps !== null) value.steps = Math.round(value.steps); // 步數一定是整數
  if (value.proteinG !== null) value.proteinG = Math.round(value.proteinG); // 克數取整數
  if (value.carbsG !== null) value.carbsG = Math.round(value.carbsG);
  if (errors.length) return { errors };
  const filled = Object.values(value).some((v) => v !== null);
  if (!filled) return { errors: ["至少填一項"] };
  return { value, errors };
}

/** 趨勢用：某欄位的最近 N 筆（依日期排序，缺值跳過）。 */
export function recent(rows: Readiness[], key: keyof ReadinessInput, n = 14): { date: string; value: number }[] {
  return rows
    .filter((r) => r[key] != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-n)
    .map((r) => ({ date: r.date, value: r[key] as number }));
}
