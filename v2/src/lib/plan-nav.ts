import { addDays, weekStart } from "@/lib/dates";

/** 排課頁用到的週期資訊（只要這幾個欄位）。 */
export interface CycleRef { id: string; name: string; startWeek: string; weeks: number }


/** 「開新週期」可選的兩個起點：本週、接在最後一個週期後面。 */
export function cycleStartChoices(cycles: CycleRef[], today: string): { thisWeek: string; afterLast: string } {
  const thisWeek = weekStart(today);
  let afterLast = thisWeek;
  for (const c of cycles) {
    const after = addDays(c.startWeek, c.weeks * 7);
    if (after > afterLast) afterLast = after;
  }
  return { thisWeek, afterLast };
}

/** 兩個週一之間差幾週（b 在 a 之後為正）。 */
export function weeksBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (7 * 86400000));
}

/**
 * 新週期起點的提醒：離今天太遠、或和既有週期重疊。
 * 回傳要顯示給教練的句子，沒有問題就回傳空陣列。
 */
export function startWeekWarnings(start: string, weeks: number, cycles: CycleRef[], today: string): string[] {
  const out: string[] = [];
  const ahead = weeksBetween(weekStart(today), weekStart(start));
  if (ahead >= 2) out.push(`這個週期要 ${ahead} 週後（${fmtDate(start, today)}）才開始，排好的課在那之前不會出現在學員那邊。`);
  if (ahead < 0) out.push(`這個週期的開始日在 ${-ahead} 週前。`);
  const end = addDays(weekStart(start), weeks * 7 - 1);
  const overlap = cycles.filter((c) => c.startWeek <= end && addDays(c.startWeek, c.weeks * 7 - 1) >= weekStart(start));
  if (overlap.length) out.push(`會和「${overlap.map((c) => c.name).join("」「")}」的日期重疊，重疊的週以開始較晚的週期為準。`);
  return out;
}

/** 日期顯示：同一年只寫月/日，不同年加上年份，避免把 2027 年看成今年。 */
export function fmtDate(date: string, today: string): string {
  const [y, m, d] = date.split("-");
  const md = `${Number(m)}/${Number(d)}`;
  return y === today.slice(0, 4) ? md : `${y}/${md}`;
}

/** 這一週的日期範圍，例如「12/14–12/20」或「2027/3/8–3/14」。 */
export function weekRange(week: string, today: string): string {
  const end = addDays(week, 6);
  const endTxt = end.slice(0, 4) === week.slice(0, 4) ? `${Number(end.slice(5, 7))}/${Number(end.slice(8, 10))}` : fmtDate(end, today);
  return `${fmtDate(week, today)} 至 ${endTxt}`;
}

/** 發布本週課表成功後顯示的提示：哪一週、幾天，學員端已經看得到。 */
export function publishNotice(week: string, dayCount: number, today: string): string {
  return `已發布 ${weekRange(week, today)} 的課表，共 ${dayCount} 天，學員那邊已經看得到。`;
}

/** 週期下拉選單的文字：名稱、開始日、總週數。 */
export function cycleOptionLabel(c: CycleRef, today: string): string {
  return `${c.name}（${fmtDate(c.startWeek, today)} 起，${c.weeks} 週）`;
}

/** 記住教練在某位學員上一次看的週，切換學員或重新整理後回到同一週。 */
export const PLAN_WEEK_KEY = "sl2-plan-week";
const KEEP_MS = 12 * 60 * 60 * 1000;
export type StoredWeeks = Record<string, { week: string; at: number }>;

export function readStoredWeek(stored: StoredWeeks | null | undefined, studentId: string, now: number): string | null {
  const hit = stored?.[studentId];
  if (!hit || typeof hit.week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(hit.week)) return null;
  if (typeof hit.at !== "number" || now - hit.at > KEEP_MS) return null;
  return hit.week;
}

export function writeStoredWeek(stored: StoredWeeks | null | undefined, studentId: string, week: string | null, now: number): StoredWeeks {
  const next: StoredWeeks = {};
  for (const [k, v] of Object.entries(stored ?? {})) if (v && now - v.at <= KEEP_MS) next[k] = v;
  if (week) next[studentId] = { week, at: now };
  else delete next[studentId];
  return next;
}
