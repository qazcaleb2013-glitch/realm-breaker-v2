import { liftOf } from "@/lib/analytics";
import type { Database } from "@/lib/types";

/**
 * 實際記錄的重量走勢：每個動作、每個訓練日一筆。
 * - topKg：當天正式組裡最重的一組
 * - avgKg：當天正式組的平均重量（每組各算一次，不加權次數）
 * 熱身組不算。同一天同一動作排了多個處方時合併計算。
 */
export interface WeightSession {
  date: string;
  topKg: number;
  avgKg: number;
  sets: number;
  /** 正式組平均次數 */
  avgReps: number;
  /** 教練當天設的重量區間（多個處方時取涵蓋範圍），沒設為 0 */
  rangeMin: number;
  rangeMax: number;
}
export interface ExerciseTrend { name: string; isMain: boolean; sessions: WeightSession[] }

const r2 = (n: number) => Math.round(n * 100) / 100;
const LIFT_ORDER = ["squat", "bench", "deadlift"];

export function weightTrend(db: Database, studentId: string): ExerciseTrend[] {
  const byExercise = new Map<string, Map<string, { loads: number[]; reps: number[]; mins: number[]; maxs: number[]; main: boolean }>>();
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || !(s.loadKg > 0)) continue;
    const rx = db.prescriptions.find((p) => p.id === s.prescriptionId);
    const day = rx && db.days.find((d) => d.id === rx.dayId);
    if (!rx || !day) continue;
    const days = byExercise.get(rx.exercise) ?? new Map();
    const cur = days.get(day.date) ?? { loads: [], reps: [], mins: [], maxs: [], main: false };
    cur.loads.push(s.loadKg); cur.reps.push(s.reps);
    cur.main = cur.main || (rx.isMain && liftOf(rx.exercise) !== null);
    if (rx.loadMaxKg > 0) { cur.mins.push(rx.loadMinKg); cur.maxs.push(rx.loadMaxKg); }
    days.set(day.date, cur);
    byExercise.set(rx.exercise, days);
  }

  const out: ExerciseTrend[] = [...byExercise].map(([name, days]) => {
    const sessions = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]): WeightSession => ({
      date,
      topKg: Math.max(...v.loads),
      avgKg: r2(v.loads.reduce((a, b) => a + b, 0) / v.loads.length),
      sets: v.loads.length,
      avgReps: r2(v.reps.reduce((a, b) => a + b, 0) / v.reps.length),
      rangeMin: v.mins.length ? Math.min(...v.mins) : 0,
      rangeMax: v.maxs.length ? Math.max(...v.maxs) : 0,
    }));
    return { name, isMain: [...days.values()].some((d) => d.main), sessions };
  });

  // 蹲、臥、硬本體在前（依序），其餘依訓練次數多到少
  const rank = (e: ExerciseTrend) => {
    const l = liftOf(e.name);
    return e.isMain && l ? LIFT_ORDER.indexOf(l) : 10;
  };
  return out.sort((a, b) => rank(a) - rank(b) || b.sessions.length - a.sessions.length || a.name.localeCompare(b.name));
}
