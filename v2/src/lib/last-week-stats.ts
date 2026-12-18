import { addDays } from "@/lib/dates";
import type { Database } from "@/lib/types";

/** 上一週同一個動作的正式組統整：平均重量（每組算一次）與最重的一組（Top set）。 */
export interface LastWeekStat {
  /** 上一週的週一 */
  weekStart: string;
  /** 算進來的正式組數 */
  sets: number;
  /** 正式組平均重量（kg，四捨五入到 0.1） */
  avgKg: number;
  /** 最重的一組；同重量取次數多的 */
  top: { kg: number; reps: number; rpe: number };
}

/**
 * 排課時給教練看：這週（week 是週一）前一週，每個動作的正式組平均重量與 Top set。
 * 只看正式組、重量大於 0、不是替代動作的組；以動作名稱對應。
 */
export function lastWeekStats(db: Database, studentId: string, week: string): Map<string, LastWeekStat> {
  const prev = addDays(week, -7);
  const end = addDays(prev, 6);
  const dayIds = new Set(db.days.filter((d) => d.studentId === studentId && d.date >= prev && d.date <= end).map((d) => d.id));
  const exerciseOf = new Map(db.prescriptions.filter((p) => dayIds.has(p.dayId)).map((p) => [p.id, p.exercise]));
  const byExercise = new Map<string, typeof db.sets>();
  for (const s of db.sets) {
    const name = exerciseOf.get(s.prescriptionId);
    if (!name || s.studentId !== studentId || !s.isWorking || !(s.loadKg > 0) || s.substitute) continue;
    const list = byExercise.get(name) ?? [];
    list.push(s);
    byExercise.set(name, list);
  }
  const out = new Map<string, LastWeekStat>();
  for (const [name, list] of byExercise) {
    const avg = list.reduce((a, s) => a + s.loadKg, 0) / list.length;
    const top = list.reduce((b, s) => (s.loadKg > b.loadKg || (s.loadKg === b.loadKg && s.reps > b.reps) ? s : b));
    out.set(name, { weekStart: prev, sets: list.length, avgKg: Math.round(avg * 10) / 10, top: { kg: top.loadKg, reps: top.reps, rpe: top.rpe } });
  }
  return out;
}
