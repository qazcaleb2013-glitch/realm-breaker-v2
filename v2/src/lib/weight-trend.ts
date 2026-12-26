import { liftOf } from "@/lib/analytics";
import { weekStart } from "@/lib/dates";
import { weekLabelOf } from "@/lib/program";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

/**
 * 實際記錄的重量走勢，以「週」為單位（週一～週日），每個動作每週一筆：
 * - topKg：這週正式組裡最重的一組（Top set）
 * - avgKg：這週所有正式組的平均重量（每組各算一次，不加權次數）
 * 熱身組不算。輔助項沒有重量區間，rangeMin / rangeMax 為 0。
 */
export interface WeightWeek {
  /** 該週週一（內部排序用，不顯示） */
  weekStart: string;
  /** 顯示用：「W6」；不在週期內就是空字串 */
  label: string;
  topKg: number;
  avgKg: number;
  sets: number;
  /** 這週有幾個訓練日練到這個動作 */
  days: number;
  /** 正式組平均次數 */
  avgReps: number;
  /** 教練那週設的重量區間（涵蓋範圍），沒設為 0 */
  rangeMin: number;
  rangeMax: number;
}
export interface ExerciseTrend { name: string; isMain: boolean; weeks: WeightWeek[] }

const r2 = (n: number) => Math.round(n * 100) / 100;
const LIFT_ORDER = ["squat", "bench", "deadlift"];

interface Acc { loads: number[]; reps: number[]; mins: number[]; maxs: number[]; dates: Set<string> }

export function weightTrend(db: Database, studentId: string): ExerciseTrend[] {
  const byExercise = new Map<string, { main: boolean; weeks: Map<string, Acc> }>();
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || !(s.loadKg > 0)) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const ex = byExercise.get(rx.exercise) ?? { main: false, weeks: new Map<string, Acc>() };
    ex.main = ex.main || (rx.isMain && liftOf(rx.exercise) !== null);
    const ws = weekStart(day.date);
    const w = ex.weeks.get(ws) ?? { loads: [], reps: [], mins: [], maxs: [], dates: new Set<string>() };
    w.loads.push(s.loadKg); w.reps.push(s.reps); w.dates.add(day.date);
    if (rx.loadMaxKg > 0) { w.mins.push(rx.loadMinKg); w.maxs.push(rx.loadMaxKg); }
    ex.weeks.set(ws, w);
    byExercise.set(rx.exercise, ex);
  }

  const out: ExerciseTrend[] = [...byExercise].map(([name, ex]) => ({
    name, isMain: ex.main,
    weeks: [...ex.weeks].sort(([a], [b]) => a.localeCompare(b)).map(([ws, v]): WeightWeek => ({
      weekStart: ws,
      label: weekLabelOf(db, studentId, ws) ?? "",
      topKg: Math.max(...v.loads),
      avgKg: r2(v.loads.reduce((a, b) => a + b, 0) / v.loads.length),
      sets: v.loads.length,
      days: v.dates.size,
      avgReps: r2(v.reps.reduce((a, b) => a + b, 0) / v.reps.length),
      rangeMin: v.mins.length ? Math.min(...v.mins) : 0,
      rangeMax: v.maxs.length ? Math.max(...v.maxs) : 0,
    })),
  }));

  // 蹲、臥、硬本體在前（依序），其餘依有紀錄的週數多到少
  const rank = (e: ExerciseTrend) => {
    const l = liftOf(e.name);
    return e.isMain && l ? LIFT_ORDER.indexOf(l) : 10;
  };
  return out.sort((a, b) => rank(a) - rank(b) || b.weeks.length - a.weeks.length || a.name.localeCompare(b.name));
}
