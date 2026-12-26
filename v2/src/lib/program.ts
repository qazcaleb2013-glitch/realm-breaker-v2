import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { setsOfRxIds, type SetIndex } from "@/lib/set-index";
import type { Database, Day } from "@/lib/types";

/**
 * 課表以「第幾週 × 第幾個訓練日（D1、D2…）」呈現，不給學員和教練看日期。
 * Day.date 只是內部排序用的錨點，不是真的訓練日期，也不綁星期幾；
 * D 幾 = 該週訓練日依錨點先後排的第幾個（幾天訓練日就是 D1..D幾，刪天自動遞補、不留洞）。
 * 編號是顯示層衍生值，不存進資料：既有課表與已記錄組數（以 dayId 關聯）不受影響。
 * 學員實際做的日期記在每一組的時間（SetLog.at）和完成時間（completedAt）。
 */

/** 在一串同週錨點日期裡，date 是第幾個訓練日（1 起算）；不在串裡就排在它該插入的位置。 */
export function dayNoAmong(dates: string[], date: string): number {
  const sorted = [...new Set(dates)].sort();
  const i = sorted.indexOf(date);
  return i >= 0 ? i + 1 : sorted.filter((d) => d < date).length + 1;
}

/** 這位學員在 date 所在週的第幾個訓練日（D 幾）。 */
export function trainingDayNo(db: Database, studentId: string, date: string): number {
  return dayNoAmong(sameWeekDays(db, studentId, date).map((d) => d.date), date);
}

/** 標題只是教練自訂名稱；舊資料把「D2」「DAY 2」填進標題的，顯示時當作沒填，避免跟自動編號打架。 */
export function displayDayTitle(title: string | null | undefined): string {
  const t = (title ?? "").trim();
  return /^D(AY)?\s*\d+$/i.test(t) ? "" : t;
}

/** 「W6 D2」；不在任何週期內就只有「D2」。 */
export function programLabel(db: Database, studentId: string, date: string): string {
  const hit = cycleWeekOf(db.cycles, studentId, date);
  const d = trainingDayNo(db, studentId, date);
  return hit ? `W${hit.weekNo} D${d}` : `D${d}`;
}

export type DayStatus = "done" | "skipped" | "todo";

/**
 * 一天的狀態：
 * - 沒練：學員按了「這天沒練」
 * - 完成：學員按了「完成這天」，或每個動作都已記錄到排定的正式組數
 * - 其他：還沒做完
 * doneOn 是實際完成的日期（真實日曆日期），沒有就是 null。
 */
export function dayStatus(db: Database, day: Day, idx?: SetIndex): { status: DayStatus; doneOn: string | null } {
  if (day.skipped) return { status: "skipped", doneOn: null };
  if (day.completedAt) return { status: "done", doneOn: day.completedAt.slice(0, 10) };
  // 給了索引就用 Map 查（結果與全表掃描完全相同）；沒給就維持原本的掃描。
  const rxs = idx ? idx.rxByDay.get(day.id) ?? [] : db.prescriptions.filter((p) => p.dayId === day.id);
  if (rxs.length === 0) return { status: "todo", doneOn: null };
  const full = idx
    ? rxs.every((p) => workingCount(db, idx, p.id) >= p.sets)
    : rxs.every((p) => db.sets.filter((s) => s.prescriptionId === p.id && s.isWorking).length >= p.sets);
  if (!full) return { status: "todo", doneOn: null };
  const last = (idx ? setsOfRxIds(db, idx, rxs.map((p) => p.id)) : db.sets.filter((s) => rxs.some((p) => p.id === s.prescriptionId))).map((s) => s.at).sort().pop();
  return { status: "done", doneOn: last ? last.slice(0, 10) : null };
}

function workingCount(db: Database, idx: SetIndex, rxId: string): number {
  let n = 0;
  for (const i of idx.setPosByRx.get(rxId) ?? []) if (db.sets[i].isWorking) n++;
  return n;
}

/** 這位學員的所有課，依排序錨點由前到後。 */
export function sortedDays(db: Database, studentId: string): Day[] {
  return db.days.filter((d) => d.studentId === studentId).sort((a, b) => a.date.localeCompare(b.date));
}

/** 目前該做的那一天：第一個還沒完成也沒標沒練的；全部做完就停在最後一天。沒有課回傳 null。 */
export function currentDay(db: Database, studentId: string, idx?: SetIndex): Day | null {
  const days = sortedDays(db, studentId);
  return days.find((d) => dayStatus(db, d, idx).status === "todo") ?? days[days.length - 1] ?? null;
}

/** 學員打開「今天」頁時為什麼停在這一天（給畫面顯示提示用）。 */
export type OpeningReason = "this-week" | "next-week" | "week-done" | "no-week";

/**
 * 學員打開「今天」頁預設顯示的那一天，以今天（台北）所在的週為準：
 * - 本週第一個還沒做完也沒標沒練的天；
 * - 本週都處理完：下一週已經排好就開下一週第一天，還沒排就停在本週最後一天；
 * - 本週沒有課：退回 currentDay（第一個還沒做完的天，全部做完就最後一天）。
 * 上週沒做完的課、歷史課表都還在，用箭頭或週選單翻回去；這裡不刪資料、也不標完成。
 */
export function openingDay(db: Database, studentId: string, today: string, idx?: SetIndex): { day: Day | null; reason: OpeningReason } {
  const tw = weekStart(today);
  const days = sortedDays(db, studentId);
  const week = days.filter((d) => weekStart(d.date) === tw);
  if (week.length === 0) return { day: currentDay(db, studentId, idx), reason: "no-week" };
  const todo = week.find((d) => dayStatus(db, d, idx).status === "todo");
  if (todo) return { day: todo, reason: "this-week" };
  const next = days.find((d) => weekStart(d.date) === addDays(tw, 7));
  if (next) return { day: next, reason: "next-week" };
  return { day: week[week.length - 1], reason: "week-done" };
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
    // 舊週期的課都做完（目前這天只是最後一天）又開了更新的週期：停在新週期第 1 週，才排得下一週。
    if (latest && latest.startWeek > w && dayStatus(db, cur).status !== "todo") return latest.startWeek;
    // 目前這天落在任何週期之外（舊的未完成課、週期刪掉後留下的課）：排課頁會顯示「沒有週期」、連週次導覽都沒有，
    // 新排的課像是消失了。改停在今天所在的週期（沒有就最近的週期第 1 週）。
    if (latest && !cycleWeekOf(db.cycles, studentId, w)) {
      const tw = weekStart(today);
      return cycleWeekOf(db.cycles, studentId, tw) ? tw : latest.startWeek;
    }
    // 目前這天所在的週期已經整個過去（例如匯入的歷史課沒標完成）：停在今天這週。
    // 否則會打開幾個月前、動作都已記錄的舊週，改了也存不進去，看起來像排好的課不見了。
    const tw = weekStart(today);
    const hit = cycleWeekOf(db.cycles, studentId, w);
    if (w < tw && hit && addDays(hit.cycle.startWeek, hit.cycle.weeks * 7) <= tw) return tw;
    return w;
  }
  return latest ? latest.startWeek : weekStart(today);
}

/** 沒指定開始週時，新週期從今天所在的這一週開始（和開新週期表單的預設「本週」一樣）。 */
export function defaultCycleStart(today: string): string {
  return weekStart(today);
}

/** 「接在最後一個週期後」選項的起點：最後一個週期結束後的那一週（只在教練明確選這個時才用）。 */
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
