import { addDays, weekStart } from "@/lib/dates";
import type { Cycle } from "@/lib/types";
import { DEFAULT_PROGRESSION, PCT_LIMIT, type Progression } from "@/lib/progression";

export const MAX_CYCLE_WEEKS = 26;

/** 正在看的是不是週期最後一週（顯示「已是最後一週＋延長」提示的條件）。 */
export function isLastCycleWeek(weekNo: number, weeks: number): boolean {
  return weeks >= 1 && weekNo >= weeks;
}

export interface NewCyclePrefill {
  name: string;
  weeks: number;
  progression?: Progression;
}

/** 開新週期表單預填：沿用目前週期的名稱（加註新週期）、總週數與推進區間，教練可改。 */
export function newCyclePrefill(
  cycle: { name: string; weeks: number; progression?: Progression } | null,
): NewCyclePrefill {
  if (!cycle) return { name: "", weeks: 4 };
  return {
    name: cycle.name ? `${cycle.name}（新週期）` : "",
    weeks: cycle.weeks,
    progression: cycle.progression,
  };
}

export function cycleEnd(c: Cycle): string {
  return addDays(c.startWeek, c.weeks * 7 - 1);
}

/**
 * 某天落在哪個週期的第幾週。週期重疊時以較晚開始的為準。
 * 沒有週期時回傳 null。
 */
export function cycleWeekOf(cycles: Cycle[], studentId: string, date: string): { cycle: Cycle; weekNo: number } | null {
  const hits = cycles
    .filter((c) => c.studentId === studentId && date >= c.startWeek && date <= cycleEnd(c))
    .sort((a, b) => b.startWeek.localeCompare(a.startWeek));
  const cycle = hits[0];
  if (!cycle) return null;
  const days = (Date.parse(`${weekStart(date)}T00:00:00Z`) - Date.parse(`${cycle.startWeek}T00:00:00Z`)) / 86400000;
  return { cycle, weekNo: Math.floor(days / 7) + 1 };
}

/** 驗證週期輸入。開始日會對齊到週一。 */
function parseProgression(raw: unknown): { value?: Progression; error?: string } {
  if (raw === undefined || raw === null) return { value: DEFAULT_PROGRESSION };
  const r = ((raw as Record<string, unknown>).stepRangePct ?? {}) as Record<string, unknown>;
  const out = {} as Progression["stepRangePct"];
  for (const k of ["squat", "bench", "deadlift"] as const) {
    const v = r[k];
    if (!Array.isArray(v) || v.length !== 2) return { error: "推進區間格式不正確" };
    const [lo, hi] = v;
    if (typeof lo !== "number" || typeof hi !== "number" || !Number.isFinite(lo) || !Number.isFinite(hi)) return { error: "推進區間需要是數字" };
    if (lo < -PCT_LIMIT || hi > PCT_LIMIT) return { error: `每週調整需在 ${-PCT_LIMIT}%～${PCT_LIMIT}%` };
    if (lo > hi) return { error: "推進區間的下限不能大於上限" };
    out[k] = [lo, hi];
  }
  return { value: { stepRangePct: out } };
}

export function parseCycle(body: Record<string, unknown>): { value?: { name: string; startWeek?: string; weeks: number; progression: Progression }; error?: string } {
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (!name) return { error: "請輸入週期名稱" };
  // 開始日只是內部排序的錨點，不給教練和學員看；沒帶就由伺服器自動排
  const start = body.startWeek;
  if (start !== undefined && start !== null && (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start)))) {
    return { error: "開始日期格式錯誤" };
  }
  const weeks = body.weeks;
  if (typeof weeks !== "number" || !Number.isInteger(weeks) || weeks < 1 || weeks > MAX_CYCLE_WEEKS) {
    return { error: `週期長度需是 1 至 ${MAX_CYCLE_WEEKS} 週` };
  }
  const prog = parseProgression(body.progression);
  if (prog.error) return { error: prog.error };
  return { value: { name, startWeek: typeof start === "string" ? weekStart(start) : undefined, weeks, progression: prog.value as Progression } };
}

export interface CycleChoice { id: string; name: string; startWeek: string; weeks: number }

/** 學員的所有週期，新的在前。 */
export function cycleChoices(cycles: Cycle[], studentId: string): CycleChoice[] {
  return cycles.filter((c) => c.studentId === studentId)
    .sort((a, b) => b.startWeek.localeCompare(a.startWeek) || b.id.localeCompare(a.id))
    .map((c) => ({ id: c.id, name: c.name, startWeek: c.startWeek, weeks: c.weeks }));
}

/** 指定 cycleId（且是這位學員的）就用它；否則今天所在的週期；再否則最近開始的週期。 */
export function pickCycle(cycles: Cycle[], studentId: string, today: string, cycleId?: string | null): Cycle | undefined {
  const mine = cycles.filter((c) => c.studentId === studentId);
  const chosen = cycleId ? mine.find((c) => c.id === cycleId) : undefined;
  if (chosen) return chosen;
  return cycleWeekOf(cycles, studentId, today)?.cycle ?? [...mine].sort((a, b) => b.startWeek.localeCompare(a.startWeek))[0];
}
