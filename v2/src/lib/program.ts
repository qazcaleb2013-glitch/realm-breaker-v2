import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import type { Database, Day } from "@/lib/types";

/**
 * 課表以「第幾週 × 第幾天（D1、D2…）」呈現，不給學員和教練看日期。
 * Day.date 只是內部排序用的錨點（週期開始日 + 週數 + 第幾天），不是真的訓練日期；
 * 學員實際做的日期記在每一組的時間（SetLog.at）和完成時間（completedAt）。
 */
export function dayNoOf(date: string): number {
  const diff = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart(date)}T00:00:00Z`)) / 86400000;
  return Math.round(diff) + 1;
}

/** 「W6 D2」；不在任何週期內就只有「D2」。 */
export function programLabel(db: Database, studentId: string, date: string): string {
  const hit = cycleWeekOf(db.cycles, studentId, date);
  return hit ? `W${hit.weekNo} D${dayNoOf(date)}` : `D${dayNoOf(date)}`;
}

export type DayStatus = "done" | "skipped" | "todo";

/**
 * 一天的狀態：
 * - 沒練：學員按了「這天沒練」
 * - 完成：學員按了「完成這天」，或每個動作都已記錄到排定的正式組數
 * - 其他：還沒做完
 * doneOn 是實際完成的日期（真實日曆日期），沒有就是 null。
 */
export function dayStatus(db: Database, day: Day): { status: DayStatus; doneOn: string | null } {
  if (day.skipped) return { status: "skipped", doneOn: null };
  if (day.completedAt) return { status: "done", doneOn: day.completedAt.slice(0, 10) };
  const rxs = db.prescriptions.filter((p) => p.dayId === day.id);
  if (rxs.length === 0) return { status: "todo", doneOn: null };
  const full = rxs.every((p) => db.sets.filter((s) => s.prescriptionId === p.id && s.isWorking).length >= p.sets);
  if (!full) return { status: "todo", doneOn: null };
  const last = db.sets.filter((s) => rxs.some((p) => p.id === s.prescriptionId)).map((s) => s.at).sort().pop();
  return { status: "done", doneOn: last ? last.slice(0, 10) : null };
}

/** 這位學員的所有課，依排序錨點由前到後。 */
export function sortedDays(db: Database, studentId: string): Day[] {
  return db.days.filter((d) => d.studentId === studentId).sort((a, b) => a.date.localeCompare(b.date));
}

/** 目前該做的那一天：第一個還沒完成也沒標沒練的；全部做完就停在最後一天。沒有課回傳 null。 */
export function currentDay(db: Database, studentId: string): Day | null {
  const days = sortedDays(db, studentId);
  return days.find((d) => dayStatus(db, d).status === "todo") ?? days[days.length - 1] ?? null;
}

/** 和這天同一週的所有天（依 D 順序）。 */
export function sameWeekDays(db: Database, studentId: string, date: string): Day[] {
  const ws = weekStart(date);
  return sortedDays(db, studentId).filter((d) => weekStart(d.date) === ws);
}

/** 這個週一所在的週：「W6」；不在任何週期內回傳 null。 */
export function weekLabelOf(db: Database, studentId: string, ws: string): string | null {
  const hit = cycleWeekOf(db.cycles, studentId, ws);
  return hit ? `W${hit.weekNo}` : null;
}

/** 前一週、後一週裡第一個有課的那一天（沒有就 null）。 */
export function adjacentWeekDay(db: Database, studentId: string, date: string, dir: -1 | 1): Day | null {
  const ws = weekStart(date);
  const days = sortedDays(db, studentId);
  if (dir === -1) {
    const prev = [...days].reverse().find((d) => weekStart(d.date) < ws);
    return prev ? sameWeekDays(db, studentId, prev.date)[0] : null;
  }
  const next = days.find((d) => weekStart(d.date) > ws);
  return next ? sameWeekDays(db, studentId, next.date)[0] : null;
}

/**
 * 排課頁預設停在哪一週：學員「目前該做的那一天」所在的週；
 * 沒有課就是最近一個週期的第 1 週；都沒有就是今天所在的週。
 */
export function defaultPlanWeek(db: Database, studentId: string, today: string): string {
  const cur = currentDay(db, studentId);
  const latest = [...db.cycles].filter((c) => c.studentId === studentId).sort((a, b) => b.startWeek.localeCompare(a.startWeek))[0];
  if (cur) {
    const w = weekStart(cur.date);
    // 舊週期的課都做完了（目前這天只是最後一天），而且已經開了更新的週期：停在新週期第 1 週，才排得下一週。
    if (latest && latest.startWeek > w && dayStatus(db, cur).status !== "todo") return latest.startWeek;
    return w;
  }
  return latest ? latest.startWeek : weekStart(today);
}

/** 新週期的起點：今天所在的週，但不能和這位學員已有的週期重疊（接在最後一個週期後面）。 */
export function nextCycleStart(db: Database, studentId: string, today: string): string {
  const thisMonday = weekStart(today);
  let start = thisMonday;
  for (const c of db.cycles) {
    if (c.studentId !== studentId) continue;
    const after = addDays(c.startWeek, c.weeks * 7);
    if (after > start) start = after;
  }
  return start;
}
