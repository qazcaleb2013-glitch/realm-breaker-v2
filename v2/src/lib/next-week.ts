import { addDays, weekStart } from "@/lib/dates";
import type { Database, Day } from "@/lib/types";

/** 學員有沒有動過這天：記過組、按了完成或沒練、寫了筆記或感覺。 */
export function dayTouched(db: Database, d: Day, rxIds?: Set<string>): boolean {
  if (d.completedAt || d.skipped || d.studentNote || d.feeling != null || d.sessionRpe != null) return true;
  const ids = rxIds ?? new Set(db.prescriptions.filter((p) => p.dayId === d.id).map((p) => p.id));
  return db.sets.some((s) => ids.has(s.prescriptionId));
}

/** 學員最後實際練的那一週（課表上的週，週一）；從來沒練過就是 null。 */
export function lastTrainedWeek(db: Database, studentId: string): string | null {
  const setRx = new Set(db.sets.filter((s) => s.studentId === studentId).map((s) => s.prescriptionId));
  const rxDay = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p.dayId]));
  const dayWithSets = new Set([...setRx].map((id) => rxDay.get(id)).filter((x): x is string => !!x));
  let last: string | null = null;
  for (const d of db.days) {
    if (d.studentId !== studentId) continue;
    const touched = dayWithSets.has(d.id) || !!d.completedAt || !!d.skipped || !!d.studentNote || d.feeling != null || d.sessionRpe != null;
    if (touched && (!last || d.date > last)) last = d.date;
  }
  return last ? weekStart(last) : null;
}

/**
 * 下一個要排的週：學員最後實際練的那週的下一週，不看日曆。
 * 學員晚一週練，這裡就跟著晚一週；從來沒練過就用今天這週。
 */
export function nextPlanWeek(db: Database, studentId: string, today: string): string {
  const last = lastTrainedWeek(db, studentId);
  return last ? addDays(last, 7) : weekStart(today);
}
