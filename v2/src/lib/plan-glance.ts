import { liftOf, type Lift } from "@/lib/analytics";
import { findDef, type ExerciseDef } from "@/lib/exercise-library";

export interface PlanGlanceItem {
  exercise: string;
  isMain: boolean;
  sets: number;
}

export interface PlanGlanceDay {
  items: readonly PlanGlanceItem[];
}

/**
 * 解析主項動作歸屬的三大項（深蹲 / 臥推 / 硬舉）：
 * 1. 優先比對教練動作庫（含別名與變化式）
 * 2. 回退核心本體比對 liftOf()
 * 3. 若教練明確標記為 isMain，再依常見主項中文／英文關鍵字兜底（例如「背蹲」「前蹲」「槓鈴臥推」「硬舉」），
 *    避免動作庫尚未載入或未建檔時出現「本週主項組數 0 組」的誤判。
 */
export function resolveMainLift(exercise: string, lib: readonly ExerciseDef[]): Lift | null {
  const name = exercise.trim();
  if (!name) return null;
  if (lib.length > 0) {
    const def = findDef(lib as ExerciseDef[], name);
    if (def) return def.lift;
  }
  const core = liftOf(name);
  if (core) return core;
  const lower = name.toLowerCase();
  if (/臥推|賽推|窄推|胸推|bench/.test(lower)) return "bench";
  if (/硬舉|硬拉|rdl|deadlift/.test(lower)) return "deadlift";
  if (/蹲|squat/.test(lower)) return "squat";
  return null;
}

/** 統計一週課表中三大主項（isMain === true）的總計畫組數。 */
export function countMainSetsByLift(
  days: readonly PlanGlanceDay[],
  lib: readonly ExerciseDef[],
): Record<Lift, number> {
  const totals: Record<Lift, number> = { squat: 0, bench: 0, deadlift: 0 };
  for (const d of days) {
    for (const it of d.items) {
      if (!it.isMain) continue;
      const lift = resolveMainLift(it.exercise, lib);
      if (!lift) continue;
      const n = Number(it.sets);
      if (Number.isFinite(n) && n > 0) totals[lift] += n;
    }
  }
  return totals;
}
