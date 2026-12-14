import { weekStart } from "@/lib/dates";
import type { Cycle, Database, Day, Prescription, SetLog } from "@/lib/types";

/**
 * 從歷史版本找回被蓋掉的課表。只「補回現在沒有的」：以 id 比對，
 * 現在已經有的天、動作、組數、週期一律不動，不會覆蓋任何現有資料。
 */
export interface MissingDay { id: string; date: string; week: string; title: string; items: number; sets: number }
export interface MissingReport { days: MissingDay[]; cycles: { id: string; name: string; startWeek: string; weeks: number }[] }

export function findMissing(current: Database, old: Database, studentId: string): MissingReport {
  const haveDay = new Set(current.days.map((d) => d.id));
  const haveCycle = new Set(current.cycles.map((c) => c.id));
  const days = old.days
    .filter((d) => d.studentId === studentId && !haveDay.has(d.id))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      id: d.id, date: d.date, week: weekStart(d.date), title: d.title ?? "",
      items: old.prescriptions.filter((p) => p.dayId === d.id).length,
      sets: old.sets.filter((s) => old.prescriptions.some((p) => p.id === s.prescriptionId && p.dayId === d.id)).length,
    }));
  const cycles = old.cycles.filter((c) => c.studentId === studentId && !haveCycle.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, startWeek: c.startWeek, weeks: c.weeks }));
  return { days, cycles };
}

/** 把指定的天（以及它們的動作、已記錄的組）和週期補回 current。回傳實際補回的數量。 */
export function restoreMissing(
  current: Database, old: Database, studentId: string, dayIds: string[], cycleIds: string[],
): { days: number; items: number; sets: number; cycles: number } {
  const haveDay = new Set(current.days.map((d) => d.id));
  const haveRx = new Set(current.prescriptions.map((p) => p.id));
  const haveSet = new Set(current.sets.map((s) => s.id));
  const haveCycle = new Set(current.cycles.map((c) => c.id));
  const wantDays = new Set(dayIds);
  let days = 0, items = 0, sets = 0, cycles = 0;

  for (const c of old.cycles) {
    if (c.studentId !== studentId || !cycleIds.includes(c.id) || haveCycle.has(c.id)) continue;
    current.cycles.push(structuredClone(c) as Cycle); cycles++;
  }
  for (const d of old.days) {
    if (d.studentId !== studentId || !wantDays.has(d.id) || haveDay.has(d.id)) continue;
    current.days.push(structuredClone(d) as Day); days++;
    for (const p of old.prescriptions.filter((x) => x.dayId === d.id)) {
      if (haveRx.has(p.id)) continue;
      current.prescriptions.push(structuredClone(p) as Prescription); items++;
      for (const s of old.sets.filter((x) => x.prescriptionId === p.id)) {
        if (haveSet.has(s.id)) continue;
        current.sets.push(structuredClone(s) as SetLog); sets++;
      }
    }
  }
  return { days, items, sets, cycles };
}
