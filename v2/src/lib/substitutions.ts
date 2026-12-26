import { programLabel } from "@/lib/program";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export interface SubstitutionEntry {
  /** 這堂課的日期（YYYY-MM-DD），只用來排序 */
  date: string;
  /** 例如「第 3 週 D2」 */
  label: string;
  original: string;
  substitute: string;
  /** 這個替代動作記了幾組（含熱身） */
  sets: number;
  /** 正式組裡最重的一組（kg × 次數）；沒有正式組就是 null */
  top: { loadKg: number; reps: number } | null;
}

/**
 * 學員用替代動作做的課（依課表動作＋替代動作名稱分組），最近的在前。
 * 只是紀錄，不影響原動作的 PR、走勢與「上次做的」。
 */
export function substitutionLog(db: Database, studentId: string, limit = 30): SubstitutionEntry[] {
  const groups = new Map<string, SubstitutionEntry>();
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.substitute) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const key = `${rx.id}|${s.substitute}`;
    let g = groups.get(key);
    if (!g) {
      g = { date: day.date, label: programLabel(db, studentId, day.date), original: rx.exercise, substitute: s.substitute, sets: 0, top: null };
      groups.set(key, g);
    }
    g.sets += 1;
    if (s.isWorking && (!g.top || s.loadKg > g.top.loadKg)) g.top = { loadKg: s.loadKg, reps: s.reps };
  }
  return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}
