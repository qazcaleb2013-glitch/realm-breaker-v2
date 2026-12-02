/** 訓練週期：設定、查詢某一週落在哪個週期的第幾週。純函式。 */
import { randomUUID } from "node:crypto";
import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { Database, Phase, TrainingCycle } from "@/lib/domain";
import { PHASE_LABEL } from "@/lib/labels";

export const CYCLE_MAX_WEEKS = 26;

export interface CycleInfo {
  cycle: TrainingCycle;
  phaseLabel: string;
  /** 這一週是週期的第幾週（1 起） */
  weekInCycle: number;
  /** 週期最後一週的週一 */
  lastWeek: string;
}

function weeksBetween(fromMonday: string, toMonday: string): number {
  const [a, b] = [fromMonday, toMonday].map((iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / (7 * 86_400_000));
}

export function describeCycle(cycle: TrainingCycle, weekStart: string): CycleInfo {
  return {
    cycle,
    phaseLabel: PHASE_LABEL[cycle.phase],
    weekInCycle: weeksBetween(cycle.startWeek, isoWeekStart(weekStart)) + 1,
    lastWeek: addDays(cycle.startWeek, 7 * (cycle.weeks - 1)),
  };
}

/** 這一週所屬的週期；有重疊時以較晚開始的為準。 */
export function cycleForWeek(db: Database, studentId: string, weekStart: string): CycleInfo | null {
  const monday = isoWeekStart(weekStart);
  const hit = (db.cycles ?? [])
    .filter((cycle) => cycle.studentId === studentId)
    .filter((cycle) => {
      const offset = weeksBetween(cycle.startWeek, monday);
      return offset >= 0 && offset < cycle.weeks;
    })
    .sort((a, b) => b.startWeek.localeCompare(a.startWeek))[0];
  return hit ? describeCycle(hit, monday) : null;
}

export interface CycleInput {
  id?: string;
  studentId: string;
  name: string;
  phase: string;
  startWeek: string;
  weeks: number;
}

/** 新增或修改週期。開始日一律對齊到那一週的週一。 */
export function saveCycle(db: Database, input: CycleInput, now = new Date()): TrainingCycle {
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("請填週期名稱");
  if (!(input.phase in PHASE_LABEL)) throw new Error("請選擇時期");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startWeek)) throw new Error("開始週格式應為 YYYY-MM-DD");
  if (!Number.isInteger(input.weeks) || input.weeks < 1 || input.weeks > CYCLE_MAX_WEEKS) {
    throw new Error(`週期長度請填 1 到 ${CYCLE_MAX_WEEKS} 週`);
  }
  const startWeek = isoWeekStart(input.startWeek);
  const stamp = now.toISOString();
  db.cycles ??= [];
  if (input.id) {
    const existing = db.cycles.find((cycle) => cycle.id === input.id && cycle.studentId === input.studentId);
    if (!existing) throw new Error("找不到這個週期");
    Object.assign(existing, { name, phase: input.phase as Phase, startWeek, weeks: input.weeks, updatedAt: stamp });
    return existing;
  }
  const cycle: TrainingCycle = {
    id: `cyc-${randomUUID()}`,
    studentId: input.studentId,
    name,
    phase: input.phase as Phase,
    startWeek,
    weeks: input.weeks,
    createdAt: stamp,
    updatedAt: stamp,
  };
  db.cycles.push(cycle);
  return cycle;
}

/** 刪除週期設定。已排好的課不受影響。 */
export function deleteCycle(db: Database, studentId: string, id: string): void {
  const before = db.cycles?.length ?? 0;
  db.cycles = (db.cycles ?? []).filter((cycle) => !(cycle.id === id && cycle.studentId === studentId));
  if (db.cycles.length === before) throw new Error("找不到這個週期");
}
