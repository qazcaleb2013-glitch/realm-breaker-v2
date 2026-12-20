import { addDays, weekStart } from "@/lib/dates";
import { cycleEnd, cycleWeekOf } from "@/lib/cycles";
import type { Database, Day } from "@/lib/types";

/**
 * 把排到錯的週（例如被排到幾個月後的新週期）搬回正確的週。
 * 只搬沒練過的天：天的 id、動作都保留，只改日期與週次。
 * 目標週原本沒練過的天會被換掉；有任何練習紀錄就整個拒絕，不動資料。
 */
export interface CycleSummary { id: string; name: string; startWeek: string; end: string; weeks: number; days: number; weeksWithDays: string[] }

export function cycleSummaries(db: Database, studentId: string): CycleSummary[] {
  return db.cycles.filter((c) => c.studentId === studentId).map((c) => {
    const end = cycleEnd(c);
    const days = db.days.filter((d) => d.studentId === studentId && d.date >= c.startWeek && d.date <= end);
    return { id: c.id, name: c.name, startWeek: c.startWeek, end, weeks: c.weeks, days: days.length, weeksWithDays: [...new Set(days.map((d) => weekStart(d.date)))].sort() };
  }).sort((a, b) => a.startWeek.localeCompare(b.startWeek));
}

const isMonday = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && weekStart(d) === d;

function touched(db: Database, d: Day): boolean {
  if (d.completedAt || d.skipped || d.studentNote || d.feeling != null || d.sessionRpe != null) return true;
  const rx = new Set(db.prescriptions.filter((p) => p.dayId === d.id).map((p) => p.id));
  return db.sets.some((s) => rx.has(s.prescriptionId));
}

export function moveWeeks(
  db: Database, studentId: string, from: string, to: string, weeks = 1,
): { error: string } | { moved: number; replaced: number } {
  if (!isMonday(from) || !isMonday(to)) return { error: "請選週一的日期" };
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) return { error: "週數要在 1 到 52" };
  if (from === to) return { error: "來源週和目標週一樣" };
  const span = weeks * 7 - 1;
  const fromEnd = addDays(from, span), toEnd = addDays(to, span);
  if (from <= toEnd && to <= fromEnd) return { error: "來源和目標的日期重疊，不能搬" };
  const mine = db.days.filter((d) => d.studentId === studentId);
  const src = mine.filter((d) => d.date >= from && d.date <= fromEnd);
  if (src.length === 0) return { error: "來源週沒有課表" };
  const tgt = mine.filter((d) => d.date >= to && d.date <= toEnd);
  const busy = [...src, ...tgt].filter((d) => touched(db, d));
  if (busy.length) return { error: `${busy.map((d) => d.date).join("、")} 已有學員的紀錄，不能搬或換掉` };

  const offset = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
  const tgtIds = new Set(tgt.map((d) => d.id));
  const tgtRx = new Set(db.prescriptions.filter((p) => tgtIds.has(p.dayId)).map((p) => p.id));
  db.days = db.days.filter((d) => !tgtIds.has(d.id));
  db.prescriptions = db.prescriptions.filter((p) => !tgtIds.has(p.dayId));
  db.adjustments = db.adjustments.filter((a) => !tgtRx.has(a.prescriptionId));
  for (const d of src) {
    d.date = addDays(d.date, offset);
    d.weekNo = cycleWeekOf(db.cycles, studentId, d.date)?.weekNo ?? d.weekNo;
  }
  return { moved: src.length, replaced: tgt.length };
}

/** 刪掉這位學員指定的週期，但只刪日期範圍內一天課表都沒有的。 */
export function removeEmptyCycles(db: Database, studentId: string, cycleIds: string[]): { removed: string[]; kept: string[] } {
  const removed: string[] = [], kept: string[] = [];
  for (const id of cycleIds) {
    const c = db.cycles.find((x) => x.id === id && x.studentId === studentId);
    if (!c) continue;
    const end = cycleEnd(c);
    if (db.days.some((d) => d.studentId === studentId && d.date >= c.startWeek && d.date <= end)) { kept.push(c.name); continue; }
    db.cycles = db.cycles.filter((x) => x.id !== id);
    removed.push(c.name);
  }
  return { removed, kept };
}

/**
 * 學員整個週期晚了（或早了）幾週才練：把整個週期連同所有天一起往後（或往前）挪。
 * 天的 id、動作、學員的紀錄、筆記、完成狀態都跟著走，只改日期；週次不變（W1 還是 W1）。
 * 挪過去的日期範圍裡若有別的課表日（不屬於這個週期的），就整個拒絕，不動資料。
 */
export function shiftCycle(
  db: Database, studentId: string, cycleId: string, weeks: number,
): { error: string } | { moved: number; from: string; to: string } {
  if (!Number.isInteger(weeks) || weeks === 0 || Math.abs(weeks) > 52) return { error: "週數要是 1 到 52（往前用負數）" };
  const c = db.cycles.find((x) => x.id === cycleId && x.studentId === studentId);
  if (!c) return { error: "找不到週期" };
  const end = cycleEnd(c);
  const mine = db.days.filter((d) => d.studentId === studentId && d.date >= c.startWeek && d.date <= end);
  const ids = new Set(mine.map((d) => d.id));
  const newStart = addDays(c.startWeek, weeks * 7);
  const newEnd = addDays(end, weeks * 7);
  const clash = db.days.filter((d) => d.studentId === studentId && !ids.has(d.id) && d.date >= newStart && d.date <= newEnd);
  if (clash.length) return { error: `挪過去會跟別的課表重疊：${clash.slice(0, 5).map((d) => d.date).join("、")}` };
  const other = db.cycles.find((x) => x.id !== c.id && x.studentId === studentId && x.startWeek <= newEnd && cycleEnd(x) >= newStart);
  if (other) return { error: `挪過去會跟週期「${other.name}」重疊` };
  for (const d of mine) d.date = addDays(d.date, weeks * 7);
  const from = c.startWeek;
  c.startWeek = newStart;
  return { moved: mine.length, from, to: newStart };
}
