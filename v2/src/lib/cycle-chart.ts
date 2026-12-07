import { addDays } from "@/lib/dates";
import type { Database } from "@/lib/types";

export interface CycleWeekBar { week: string; label: string; volumeKg: number; avgRpe: number | null; mainSets: number }

/** 週期每週排的主項量（組×次×計畫重量）與平均目標 RPE。只看排課，不看實際紀錄。 */
export function cycleChart(db: Database, cycleId: string): CycleWeekBar[] {
  const c = db.cycles.find((x) => x.id === cycleId);
  if (!c) return [];
  return Array.from({ length: c.weeks }, (_, i) => {
    const week = addDays(c.startWeek, i * 7);
    const end = addDays(week, 6);
    const dayIds = new Set(db.days.filter((d) => d.studentId === c.studentId && d.date >= week && d.date <= end).map((d) => d.id));
    const rx = db.prescriptions.filter((p) => dayIds.has(p.dayId) && p.isMain);
    let volumeKg = 0, rpeSum = 0, rpeN = 0, mainSets = 0;
    for (const p of rx) {
      const kg = p.plannedKg || (p.loadMinKg + p.loadMaxKg) / 2;
      volumeKg += p.sets * p.reps * kg;
      mainSets += p.sets;
      if ((p.effort ?? "rpe") === "rpe" && p.targetRpe > 0) { rpeSum += p.targetRpe * p.sets; rpeN += p.sets; }
    }
    return { week, label: `W${i + 1}`, volumeKg: Math.round(volumeKg), avgRpe: rpeN ? Math.round((rpeSum / rpeN) * 10) / 10 : null, mainSets };
  });
}
