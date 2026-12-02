import { addDays, weekStart } from "@/lib/dates";
import type { Cycle } from "@/lib/types";

export const MAX_CYCLE_WEEKS = 26;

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
export function parseCycle(body: Record<string, unknown>): { value?: { name: string; startWeek: string; weeks: number }; error?: string } {
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (!name) return { error: "請輸入週期名稱" };
  const start = body.startWeek;
  if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) {
    return { error: "開始日期格式錯誤" };
  }
  const weeks = body.weeks;
  if (typeof weeks !== "number" || !Number.isInteger(weeks) || weeks < 1 || weeks > MAX_CYCLE_WEEKS) {
    return { error: `週期長度需是 1–${MAX_CYCLE_WEEKS} 週` };
  }
  return { value: { name, startWeek: weekStart(start), weeks } };
}
