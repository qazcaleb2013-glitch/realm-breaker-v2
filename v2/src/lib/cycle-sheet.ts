import { liftOf, LIFT_LABEL, type Lift } from "@/lib/analytics";
import { cycleChoices, cycleWeekOf, pickCycle, type CycleChoice } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

/**
 * 週期總表：把整個週期每一週「排定」的課橫向攤開（週為欄、動作為列），
 * 並算出蹲／臥／硬與輔助項的容量對比。只呈現排定的數字，不判讀。
 * 天數不綁日期：同一週裡第 N 個訓練日（依日期排序）對應各週的第 N 天。
 */
export interface SheetItem {
  exercise: string; isMain: boolean; sets: number; reps: number; targetRpe: number;
  /** 強度指標：RPE、RIR、MRS（技術力竭）；輔助項沒有重量區間 */
  effort: "rpe" | "rir" | "mrs"; targetRir: number | null;
  plannedKg: number; loadMinKg: number; loadMaxKg: number;
  scheme?: "straight" | "topset"; topSetReps?: number; backoffPct?: number;
}
export interface SheetDay { title: string; items: SheetItem[] }
export interface LiftSummary { topKg: number | null; sets: number; tonnage: number; /** 這週實際記錄的噸位（重量 × 次數，正式組）；只算有紀錄的週 */ actualTonnage: number }
export interface WeekSummary {
  lifts: Record<Lift, LiftSummary>;
  /** 輔助項不設重量，所以容量看「排定組數／次數」與「學員實際記錄的噸位」 */
  accessory: { sets: number; reps: number; tonnage: number; actualTonnage: number };
  totalTonnage: number;
}
export interface SheetWeek { weekNo: number; weekStart: string; days: SheetDay[]; summary: WeekSummary }
export interface CycleSheet {
  cycle: { id: string; name: string; startWeek: string; weeks: number; currentWeek: number | null } | null;
  /** 這位學員所有週期（新的在前，含匯入的歷史週期），給畫面切換用 */
  cycles: CycleChoice[];
  weeks: SheetWeek[];
  /** 第 N 天的列：標題與動作名稱（各週動作的聯集，依第一次出現的順序） */
  rows: { title: string; exercises: { name: string; isMain: boolean }[] }[];
  liftLabels: Record<Lift, string>;
}

const LIFTS: Lift[] = ["squat", "bench", "deadlift"];
const round = (n: number) => Math.round(n * 10) / 10;
/**
 * 計畫總量（kg）。直排 = 計畫重量 × 次數 × 組數；
 * Top set = Top（計畫重量 × Top 次數）＋ 回拉（計畫重量 × 回拉% × 次數 × 回拉組數）。
 * 這只是計畫值；實際總量看學員的紀錄（進度頁）。
 */
export const tonnageOf = (i: SheetItem) => {
  if (i.scheme === "topset" && i.topSetReps && i.backoffPct) {
    return i.plannedKg * i.topSetReps + i.plannedKg * (i.backoffPct / 100) * i.reps * Math.max(0, i.sets - 1);
  }
  return i.plannedKg * i.reps * i.sets;
};

/** 是不是蹲／臥／硬本體的主項（變化式與輔助都算輔助）。 */
export function mainLiftOf(i: SheetItem): Lift | null {
  return i.isMain ? liftOf(i.exercise) : null;
}

export function summarize(days: SheetDay[]): WeekSummary {
  const lifts = Object.fromEntries(LIFTS.map((l) => [l, { topKg: null, sets: 0, tonnage: 0, actualTonnage: 0 } as LiftSummary])) as Record<Lift, LiftSummary>;
  const accessory = { sets: 0, reps: 0, tonnage: 0, actualTonnage: 0 };
  for (const d of days) {
    for (const i of d.items) {
      const lift = mainLiftOf(i);
      if (lift) {
        const l = lifts[lift];
        l.topKg = l.topKg === null ? i.plannedKg : Math.max(l.topKg, i.plannedKg);
        l.sets += i.sets; l.tonnage += tonnageOf(i);
      } else {
        accessory.sets += i.sets; accessory.reps += i.sets * i.reps; accessory.tonnage += tonnageOf(i);
      }
    }
  }
  for (const l of LIFTS) lifts[l].tonnage = Math.round(lifts[l].tonnage);
  accessory.tonnage = Math.round(accessory.tonnage);
  const totalTonnage = Math.round(LIFTS.reduce((a, l) => a + lifts[l].tonnage, 0) + accessory.tonnage);
  return { lifts, accessory, totalTonnage };
}

/** 這週學員實際記錄的大項噸位（正式組，重量 × 次數），依蹲／推／拉分開。 */
function actualLiftTonnage(db: Database, studentId: string, ws: string): Record<Lift, number> {
  const out = { squat: 0, bench: 0, deadlift: 0 } as Record<Lift, number>;
  const end = addDays(ws, 6);
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day || day.date < ws || day.date > end || !rx.isMain) continue;
    const lift = liftOf(rx.exercise);
    if (lift) out[lift] += s.loadKg * s.reps;
  }
  for (const l of LIFTS) out[l] = Math.round(out[l]);
  return out;
}

/** 這週學員實際記錄的輔助項噸位（正式組，重量 × 次數）。 */
function actualAccessoryTonnage(db: Database, studentId: string, ws: string): number {
  const end = addDays(ws, 6);
  let total = 0;
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day || day.date < ws || day.date > end) continue;
    if (rx.isMain && liftOf(rx.exercise)) continue; // 主項不算輔助
    total += s.loadKg * s.reps;
  }
  return Math.round(total);
}

function weekDays(db: Database, studentId: string, ws: string): SheetDay[] {
  return db.days
    .filter((d) => d.studentId === studentId && d.date >= ws && d.date <= addDays(ws, 6))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      title: d.title,
      items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order).map((p) => ({
        exercise: p.exercise, isMain: p.isMain, sets: p.sets, reps: p.reps, targetRpe: p.targetRpe,
        effort: p.effort ?? "rpe", targetRir: p.targetRir ?? null,
        plannedKg: p.plannedKg, loadMinKg: p.loadMinKg, loadMaxKg: p.loadMaxKg,
        scheme: p.scheme ?? "straight", topSetReps: p.topSetReps, backoffPct: p.backoffPct,
      })),
    }));
}

/** 指定的週期；沒指定用今天所在的週期；沒有就取最近開始的；完全沒有週期就列最近 8 週。 */
export function buildCycleSheet(db: Database, studentId: string, today: string, cycleId?: string | null): CycleSheet {
  const hit = cycleWeekOf(db.cycles, studentId, today);
  const cycle = pickCycle(db.cycles, studentId, today, cycleId);

  const count = cycle ? cycle.weeks : 8;
  const first = cycle ? cycle.startWeek : addDays(weekStart(today), -7 * 7);
  const weeks: SheetWeek[] = Array.from({ length: count }, (_, i) => {
    const ws = addDays(first, i * 7);
    const days = weekDays(db, studentId, ws);
    const summary = summarize(days);
    summary.accessory.actualTonnage = actualAccessoryTonnage(db, studentId, ws);
    const actual = actualLiftTonnage(db, studentId, ws);
    for (const l of LIFTS) summary.lifts[l].actualTonnage = actual[l];
    return { weekNo: i + 1, weekStart: ws, days, summary };
  });

  const maxDays = Math.max(0, ...weeks.map((w) => w.days.length));
  const rows = Array.from({ length: maxDays }, (_, n) => {
    const seen = new Map<string, boolean>();
    let title = "";
    for (const w of weeks) {
      const d = w.days[n];
      if (!d) continue;
      if (d.title) title = d.title;
      for (const i of d.items) if (!seen.has(i.exercise)) seen.set(i.exercise, i.isMain);
    }
    return { title, exercises: [...seen].map(([name, isMain]) => ({ name, isMain })) };
  });

  return {
    cycle: cycle ? { id: cycle.id, name: cycle.name, startWeek: cycle.startWeek, weeks: cycle.weeks, currentWeek: hit && hit.cycle.id === cycle.id ? hit.weekNo : null } : null,
    cycles: cycleChoices(db.cycles, studentId), weeks, rows, liftLabels: LIFT_LABEL,
  };
}

export const r1 = round;
