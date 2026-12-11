import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { studentE1rm } from "@/lib/rpe-table";
import { cycleChoices, cycleWeekOf, pickCycle, type CycleChoice } from "@/lib/cycles";
import { programLabel } from "@/lib/program";
import { addDays, weekStart } from "@/lib/dates";
import type { Database } from "@/lib/types";

/**
 * 中週期逐週數據：計畫與實際並列，只呈現、不判讀。
 * 「主項」用動作名稱歸到蹲／臥／硬本體（變化式不算）。
 */
export interface LiftWeek {
  plannedTopKg: number | null;
  actualTopKg: number | null;
  /** 排定的目標 RPE（該週此主項各處方的平均） */
  targetRpe: number | null;
  /** 實際正式組的平均 RPE（學員自評） */
  actualRpe: number | null;
  e1rm: number | null;
  plannedSets: number;
  doneSets: number;
}

export interface WeekRow {
  weekNo: number;
  weekStart: string;
  lifts: Record<Lift, LiftWeek>;
  plannedSets: number;
  doneSets: number;
  tonnageKg: number;
  hrv: number | null;
  restingHr: number | null;
  sleepHours: number | null;
  steps: number | null;
  bodyweightKg: number | null;
  notes: { date: string; label: string; title: string; text: string }[];
}

export interface CycleOverview {
  cycle: { id: string; name: string; startWeek: string; weeks: number; currentWeek: number | null } | null;
  /** 這位學員所有週期（新的在前，含匯入的歷史週期），給畫面切換用 */
  cycles: CycleChoice[];
  weeks: WeekRow[];
  liftLabels: Record<Lift, string>;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
const LIFTS: Lift[] = ["squat", "bench", "deadlift"];

export function weekRow(db: Database, studentId: string, ws: string, weekNo: number): WeekRow {
  const we = addDays(ws, 6);
  const days = db.days.filter((d) => d.studentId === studentId && d.date >= ws && d.date <= we).sort((a, b) => a.date.localeCompare(b.date));
  const dayIds = new Set(days.map((d) => d.id));
  const rxs = db.prescriptions.filter((p) => dayIds.has(p.dayId));
  const rxIds = new Set(rxs.map((p) => p.id));
  const working = db.sets.filter((s) => rxIds.has(s.prescriptionId) && s.isWorking);

  const lifts = {} as Record<Lift, LiftWeek>;
  const est1rm = studentE1rm(db, studentId);
  for (const lift of LIFTS) {
    const mine = rxs.filter((p) => liftOf(p.exercise) === lift);
    const ids = new Set(mine.map((p) => p.id));
    const sets = working.filter((s) => ids.has(s.prescriptionId));
    lifts[lift] = {
      plannedTopKg: max(mine.map((p) => p.plannedKg)),
      actualTopKg: max(sets.map((s) => s.loadKg)),
      targetRpe: avg(mine.map((p) => p.targetRpe)),
      actualRpe: avg(sets.map((s) => s.rpe)),
      e1rm: max(sets.map((s) => est1rm.byLift(lift, s.loadKg, s.reps, s.rpe)).filter((x): x is number => x !== null)),
      plannedSets: mine.reduce((a, p) => a + p.sets, 0),
      doneSets: sets.length,
    };
  }

  const ready = db.readiness.filter((r) => r.studentId === studentId && r.date >= ws && r.date <= we);
  const pick = (k: "hrv" | "restingHr" | "sleepHours" | "steps" | "bodyweightKg") =>
    avg(ready.map((r) => r[k]).filter((v): v is number => typeof v === "number"));

  return {
    weekNo, weekStart: ws, lifts,
    plannedSets: rxs.reduce((a, p) => a + p.sets, 0),
    doneSets: working.length,
    tonnageKg: Math.round(working.reduce((a, s) => a + s.loadKg * s.reps, 0)),
    hrv: pick("hrv"), restingHr: pick("restingHr"), sleepHours: pick("sleepHours"), steps: (() => { const v = pick("steps"); return v === null ? null : Math.round(v); })(), bodyweightKg: pick("bodyweightKg"),
    notes: days.filter((d) => d.studentNote?.trim()).map((d) => ({ date: d.date, label: programLabel(db, studentId, d.date), title: d.title, text: d.studentNote as string })),
  };
}

/**
 * 有指定週期就用指定的；否則以今天所在的週期為準；今天不在任何週期時，取最近開始的週期；
 * 完全沒有週期時，列出最近 6 週。
 */
export function cycleOverview(db: Database, studentId: string, today: string, cycleId?: string | null): CycleOverview {
  const hit = cycleWeekOf(db.cycles, studentId, today);
  const cycle = pickCycle(db.cycles, studentId, today, cycleId);
  const cycles = cycleChoices(db.cycles, studentId);

  if (!cycle) {
    const start = addDays(weekStart(today), -35);
    return {
      cycle: null, cycles, liftLabels: LIFT_LABEL,
      weeks: Array.from({ length: 6 }, (_, i) => weekRow(db, studentId, addDays(start, i * 7), i + 1)),
    };
  }
  return {
    cycle: { id: cycle.id, name: cycle.name, startWeek: cycle.startWeek, weeks: cycle.weeks, currentWeek: hit && hit.cycle.id === cycle.id ? hit.weekNo : null },
    cycles, liftLabels: LIFT_LABEL,
    weeks: Array.from({ length: cycle.weeks }, (_, i) => weekRow(db, studentId, addDays(cycle.startWeek, i * 7), i + 1)),
  };
}
