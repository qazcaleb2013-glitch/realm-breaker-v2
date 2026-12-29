import { liftOf } from "@/lib/analytics";
import { PATTERN_LABEL, REPORT_PATTERNS, patternOf, type Pattern } from "@/lib/accessory-pattern";
import { addDays, weekStart } from "@/lib/dates";
import { planStatusFor, type StudentPlanStatus } from "@/lib/plan-status";
import type { Database, Prescription } from "@/lib/types";

/**
 * 排完一週的課之後，和前一週比：總組數、容量、輔助項的水平／垂直推拉和核心有沒有維持或進步。
 * 組數和容量是「兩週排的課」互比。主項用排的建議重量；輔助項排課不設重量，用他實際做過的重量估。
 * 輔助項的進退看他「最近兩次有練的週」各自最重的一組。純計算，不改任何資料。
 */
export interface LoadTotals { sets: number; volumeKg: number; mainSets: number; mainVolumeKg: number }

export type Trend = "up" | "same" | "down" | "first" | "none";
export interface AccessoryMove {
  name: string;
  trend: Trend;
  /** 自重動作比次數，其他比重量 */
  unit: "kg" | "次";
  from: number | null;
  to: number | null;
}
export interface PatternRow { pattern: Pattern; label: string; sets: number; prevSets: number; moves: AccessoryMove[] }

export interface WeekCompare {
  week: string;
  prevWeek: string;
  /** 目標週的排課燈號（沒排完時數字只算已排的） */
  status: Pick<StudentPlanStatus, "light" | "missingDayNos" | "emptyDayNos">;
  now: LoadTotals;
  prev: LoadTotals;
  patterns: PatternRow[];
  /** 分不出類別的輔助項 */
  unknown: string[];
  /** 沒有重量紀錄、沒算進容量的動作（含自重） */
  noWeight: string[];
}

interface WeekBest { week: string; kg: number; reps: number; avgKg: number }

export function compareWeek(db: Database, studentId: string, week: string): WeekCompare {
  const prevWeek = addDays(week, -7);
  const dayDate = new Map(db.days.filter((d) => d.studentId === studentId).map((d) => [d.id, d.date]));
  const rx = db.prescriptions.filter((p) => p.studentId === studentId && dayDate.has(p.dayId));
  const rxById = new Map(rx.map((p) => [p.id, p]));
  const weekOf = (p: Prescription) => weekStart(dayDate.get(p.dayId)!);

  // 每個動作每週實際做的正式組（不算替代動作）
  const done = new Map<string, Map<string, { kgs: number[]; kg: number; reps: number }>>();
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute || !(s.reps >= 1)) continue;
    const p = rxById.get(s.prescriptionId);
    if (!p) continue;
    const name = p.exercise.trim();
    const byWeek = done.get(name) ?? done.set(name, new Map()).get(name)!;
    const ws = weekOf(p);
    const w = byWeek.get(ws) ?? byWeek.set(ws, { kgs: [], kg: 0, reps: 0 }).get(ws)!;
    if (s.loadKg > 0) w.kgs.push(s.loadKg);
    if (s.loadKg > w.kg || (s.loadKg === w.kg && s.reps > w.reps)) { w.kg = s.loadKg; w.reps = s.reps; }
  }
  /** 目標週之前有練的週，新的在前 */
  const history = (name: string, before: string): WeekBest[] =>
    [...(done.get(name) ?? [])].filter(([ws]) => ws < before).sort(([a], [b]) => b.localeCompare(a))
      .map(([ws, w]) => ({ week: ws, kg: w.kg, reps: w.reps, avgKg: w.kgs.length ? w.kgs.reduce((a, b) => a + b, 0) / w.kgs.length : 0 }));

  const noWeight = new Set<string>();
  const totals = (ws: string): LoadTotals => {
    const t: LoadTotals = { sets: 0, volumeKg: 0, mainSets: 0, mainVolumeKg: 0 };
    for (const p of rx) {
      if (weekOf(p) !== ws) continue;
      const name = p.exercise.trim();
      let kg = p.plannedKg || (p.loadMinKg + p.loadMaxKg) / 2;
      // 沒排重量（輔助項）：那週有做就用那週的平均，不然用之前最近一次
      if (!(kg > 0)) kg = history(name, addDays(ws, 7)).find((h) => h.avgKg > 0)?.avgKg ?? 0;
      const volume = p.scheme === "topset"
        ? kg * (p.topSetReps ?? p.reps) + kg * ((p.backoffPct ?? 100) / 100) * p.reps * Math.max(0, p.sets - 1)
        : kg * p.reps * p.sets;
      if (!(kg > 0)) noWeight.add(name);
      t.sets += p.sets;
      t.volumeKg += volume;
      if (p.isMain && liftOf(name)) { t.mainSets += p.sets; t.mainVolumeKg += volume; }
    }
    return { ...t, volumeKg: Math.round(t.volumeKg), mainVolumeKg: Math.round(t.mainVolumeKg) };
  };

  const move = (name: string): AccessoryMove => {
    const [latest, before] = history(name, week);
    if (!latest) return { name, trend: "none", unit: "kg", from: null, to: null };
    const bodyweight = latest.kg === 0 && (!before || before.kg === 0);
    const unit = bodyweight ? "次" : "kg";
    const to = bodyweight ? latest.reps : latest.kg;
    if (!before) return { name, trend: "first", unit, from: null, to };
    const from = bodyweight ? before.reps : before.kg;
    return { name, trend: to > from ? "up" : to < from ? "down" : "same", unit, from, to };
  };

  const accessories = rx.filter((p) => !p.isMain && (weekOf(p) === week || weekOf(p) === prevWeek));
  const setsIn = (pattern: Pattern, ws: string) => accessories.filter((p) => weekOf(p) === ws && patternOf(p.exercise) === pattern).reduce((a, p) => a + p.sets, 0);
  const patterns = REPORT_PATTERNS.map((pattern): PatternRow => {
    const names = [...new Set(accessories.filter((p) => weekOf(p) === week && patternOf(p.exercise) === pattern).map((p) => p.exercise.trim()))];
    return { pattern, label: PATTERN_LABEL[pattern], sets: setsIn(pattern, week), prevSets: setsIn(pattern, prevWeek), moves: names.map(move) };
  });

  const { light, missingDayNos, emptyDayNos } = planStatusFor(db, studentId, "", week);
  return {
    week, prevWeek, status: { light, missingDayNos, emptyDayNos },
    now: totals(week), prev: totals(prevWeek), patterns,
    unknown: [...new Set(accessories.filter((p) => patternOf(p.exercise) === "unknown").map((p) => p.exercise.trim()))],
    noWeight: [...noWeight],
  };
}
