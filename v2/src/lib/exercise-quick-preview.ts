import { liftOf, type Lift } from "@/lib/analytics";
import { cycleWeekOf, pickCycle } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { displayDayTitle, dayNoAmong } from "@/lib/program";
import { studentE1rm } from "@/lib/rpe-table";
import { rpeIsPicked } from "@/lib/rpe-target";
import { buildSetIndex, setsOfRxIds } from "@/lib/set-index";
import type { Database, Effort, Prescription, PrescriptionScheme, SetLog } from "@/lib/types";

export interface ExerciseQuickSet {
  id: string;
  /** 該週第幾個訓練日（1 起算） */
  dayNo: number;
  date: string;
  /** 正式組序號（從 1 起算，不含熱身組） */
  workingSetNo: number;
  loadKg: number;
  reps: number;
  rpe: number;
  rpePicked: boolean;
  rir?: number | null;
  mrs?: boolean | null;
  effort: Effort;
  isTopSet: boolean;
  e1rm: number | null;
}

export interface ExerciseTrendPoint {
  weekStart: string;
  /** 週期內為 "W1" 到 "W12"；無週期退回模式為 "MM/DD" */
  label: string;
  weekNo: number | null;
  /** 該週最高估計 1RM；未完成週次為 null（不填 0） */
  e1rm: number | null;
  /** 該週頂組重量（kg）；未完成週次為 null（不填 0） */
  topKg: number | null;
  topReps: number | null;
  topRpe: number | null;
  sets: number;
  tonnageKg: number;
  isCurrent: boolean;
  hasPlan: boolean;
  hasData: boolean;
}

export interface ExerciseCurrentPrescription {
  dayNo: number;
  date: string;
  dayTitle: string;
  isMain: boolean;
  sets: number;
  reps: number;
  effort: Effort;
  targetRpe: number;
  targetRir?: number;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg: number;
  scheme?: PrescriptionScheme;
  topSetReps?: number;
  backoffPct?: number;
  backoffRpe?: number;
  note: string;
  warmup?: string;
}

export interface ExerciseQuickPreview {
  studentId: string;
  studentName: string;
  exercise: string;
  matchedExercise: string;
  week: string;
  lastWeekStart: string;
  lastWeekLabel: string;
  prevWeekLabel: string;
  currentWeekLabel: string;
  cycle: {
    id: string;
    name: string;
    startWeek: string;
    weeks: number;
    currentWeekNo: number | null;
  } | null;
  lastWeekSets: ExerciseQuickSet[];
  lastWeekTotals: {
    sets: number;
    tonnageKg: number;
    prevSets: number | null;
    prevTonnageKg: number | null;
    setsDelta: number | null;
    tonnageDeltaKg: number | null;
    tonnageDeltaPct: number | null;
  };
  bestE1rm: {
    value: number | null;
    weekLabel: string | null;
    lastWeekValue: number | null;
    prevWeekValue: number | null;
    deltaKg: number | null;
  };
  trend: {
    mode: "cycle" | "all-available";
    points: ExerciseTrendPoint[];
    completedWeeks: number;
    plannedWeeks: number;
  };
  currentPrescriptions: ExerciseCurrentPrescription[];
  hasAnyHistory: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const mdLabel = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const normName = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

function isBetterTopSet(a: Pick<SetLog, "loadKg" | "reps" | "rpe">, b: Pick<SetLog, "loadKg" | "reps" | "rpe">): boolean {
  if (a.loadKg !== b.loadKg) return a.loadKg > b.loadKg;
  if (a.reps !== b.reps) return a.reps > b.reps;
  return a.rpe > b.rpe;
}

/** 找出符合指定動作的處方；若傳入 lift（由學員頁主項列帶入）且精確名稱無紀錄，退回比對該大項的比賽主項。 */
function matchPrescriptions(
  rxs: Prescription[],
  exercise: string,
  lift?: Lift | null,
): { matched: Prescription[]; matchedExercise: string } {
  const target = normName(exercise);
  const exact = rxs.filter((p) => normName(p.exercise) === target);
  if (exact.length > 0 || !lift) {
    return { matched: exact, matchedExercise: exact[0]?.exercise.trim() || exercise.trim() };
  }
  const byLift = rxs.filter((p) => p.isMain && liftOf(p.exercise) === lift);
  if (byLift.length > 0) {
    // 取最近使用或最多筆的實際名稱作為顯示對照
    const latest = byLift[byLift.length - 1];
    return { matched: byLift, matchedExercise: latest.exercise.trim() };
  }
  return { matched: [], matchedExercise: exercise.trim() };
}

/**
 * 教練端長按動作的快速參考摘要（唯讀計算，不修改資料）：
 * - 上週每一組（重量 × 次數 @RPE）並標示頂組
 * - 上週總組數與總噸位，與前一週比較
 * - 最佳 e1RM
 * - 趨勢圖：涵蓋目前訓練週期全部週次（W1 到 W{weeks}），未完成週次為 null（不填 0）；
 *   若學員沒有定義週期，退回顯示所有可用的週次
 * - 本週處方對照
 */
export function buildExerciseQuickPreview(
  db: Database,
  studentId: string,
  exercise: string,
  opts: { week?: string; lift?: Lift | null; today?: string } = {},
): ExerciseQuickPreview | null {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;

  const cleanExercise = exercise.trim();
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const viewedWeek = weekStart(opts.week || today);
  const lastWeekStart = addDays(viewedWeek, -7);
  const prevPrevWeekStart = addDays(viewedWeek, -14);

  const idx = buildSetIndex(db);
  const est = studentE1rm(db, studentId);

  // 嚴格限定目前學員的訓練日與處方
  const studentDays = db.days
    .filter((d) => d.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dayById = new Map(studentDays.map((d) => [d.id, d]));
  const datesByWeek = new Map<string, string[]>();
  for (const d of studentDays) {
    const ws = weekStart(d.date);
    const list = datesByWeek.get(ws) ?? [];
    list.push(d.date);
    datesByWeek.set(ws, list);
  }
  const dayNoOf = (date: string) => dayNoAmong(datesByWeek.get(weekStart(date)) ?? [date], date);

  const studentRxs = db.prescriptions.filter((p) => p.studentId === studentId && dayById.has(p.dayId));
  const { matched: matchedRxs, matchedExercise } = matchPrescriptions(studentRxs, cleanExercise, opts.lift);
  const rxById = new Map(matchedRxs.map((p) => [p.id, p]));

  // 依週分桶：已規劃的週次與實際完成的正式組
  const plannedWeeksSet = new Set<string>();
  const rxsByWeek = new Map<string, Prescription[]>();
  for (const p of matchedRxs) {
    const day = dayById.get(p.dayId);
    if (!day) continue;
    const ws = weekStart(day.date);
    plannedWeeksSet.add(ws);
    const list = rxsByWeek.get(ws) ?? [];
    list.push(p);
    rxsByWeek.set(ws, list);
  }

  interface EnrichedSet {
    set: SetLog;
    rx: Prescription;
    date: string;
    dayNo: number;
    week: string;
    effort: Effort;
    rpePicked: boolean;
    e1rm: number | null;
  }

  const allSets = setsOfRxIds(db, idx, rxById.keys())
    .filter((s) => s.studentId === studentId && s.isWorking && !s.isTest && !s.substitute && s.reps >= 1);

  const setsByWeek = new Map<string, EnrichedSet[]>();
  for (const s of allSets) {
    const rx = rxById.get(s.prescriptionId);
    const day = rx ? dayById.get(rx.dayId) : undefined;
    if (!rx || !day) continue;
    const ws = weekStart(day.date);
    const effort: Effort = rx.effort ?? "rpe";
    const picked = effort !== "mrs" && rpeIsPicked(s) && s.rpe > 0;
    const calcE1rm =
      picked && s.loadKg > 0
        ? est.forExercise(rx.exercise, s.loadKg, s.reps, s.rpe).e1rm
        : null;
    const entry: EnrichedSet = {
      set: s,
      rx,
      date: day.date,
      dayNo: dayNoOf(day.date),
      week: ws,
      effort,
      rpePicked: picked,
      e1rm: calcE1rm,
    };
    const list = setsByWeek.get(ws) ?? [];
    list.push(entry);
    setsByWeek.set(ws, list);
  }

  // 每週內的組依日期與組序穩定排序
  for (const list of setsByWeek.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date) || a.rx.order - b.rx.order || a.set.setNo - b.set.setNo);
  }

  // 週期判定：優先用檢視週所屬週期；若未指定週才退回目前週期；無定義週期時為 null
  const viewedCycleHit = cycleWeekOf(db.cycles, studentId, viewedWeek);
  const pickedCycle = viewedCycleHit?.cycle ?? (!opts.week ? pickCycle(db.cycles, studentId, today) : undefined) ?? null;

  const weekLabel = (ws: string): string => {
    const hit = cycleWeekOf(db.cycles, studentId, ws);
    if (hit) return `W${hit.weekNo}`;
    return `${mdLabel(ws)} 週`;
  };

  // 上週明細與頂組標記
  const rawLastWeek = setsByWeek.get(lastWeekStart) ?? [];
  let topSetId: string | null = null;
  let bestSet: EnrichedSet | null = null;
  for (const item of rawLastWeek) {
    if (!(item.set.loadKg > 0)) continue;
    if (!bestSet || isBetterTopSet(item.set, bestSet.set)) {
      bestSet = item;
      topSetId = item.set.id;
    }
  }
  const perRxWorkingCount = new Map<string, number>();
  const lastWeekSets: ExerciseQuickSet[] = rawLastWeek.map((item) => {
    const nextNo = (perRxWorkingCount.get(item.rx.id) ?? 0) + 1;
    perRxWorkingCount.set(item.rx.id, nextNo);
    return {
      id: item.set.id,
      dayNo: item.dayNo,
      date: item.date,
      workingSetNo: nextNo,
      loadKg: item.set.loadKg,
      reps: item.set.reps,
      rpe: item.set.rpe,
      rpePicked: item.rpePicked,
      rir: item.set.rir,
      mrs: item.set.mrs,
      effort: item.effort,
      isTopSet: topSetId !== null && item.set.id === topSetId,
      e1rm: item.e1rm,
    };
  });

  // 上週總組數與總噸位，與前一週（prevPrevWeekStart）比較
  const calcTotals = (list: EnrichedSet[]) => ({
    sets: list.length,
    tonnageKg: Math.round(list.reduce((sum, x) => sum + x.set.loadKg * x.set.reps, 0)),
  });
  const lwTotals = calcTotals(rawLastWeek);
  const rawPrevPrev = setsByWeek.get(prevPrevWeekStart) ?? [];
  const hasPrevPrev = rawPrevPrev.length > 0;
  const ppTotals = hasPrevPrev ? calcTotals(rawPrevPrev) : null;
  const setsDelta = ppTotals ? lwTotals.sets - ppTotals.sets : null;
  const tonnageDeltaKg = ppTotals ? lwTotals.tonnageKg - ppTotals.tonnageKg : null;
  const tonnageDeltaPct =
    ppTotals && ppTotals.tonnageKg > 0 && tonnageDeltaKg !== null
      ? r1((tonnageDeltaKg / ppTotals.tonnageKg) * 100)
      : null;

  // 彙整單週趨勢點（無完成組數時 e1rm 與 topKg 必為 null，不填 0）
  const summarizeWeekPoint = (
    ws: string,
    label: string,
    weekNo: number | null,
    hasPlan: boolean,
  ): ExerciseTrendPoint => {
    const list = setsByWeek.get(ws) ?? [];
    if (list.length === 0) {
      return {
        weekStart: ws,
        label,
        weekNo,
        e1rm: null,
        topKg: null,
        topReps: null,
        topRpe: null,
        sets: 0,
        tonnageKg: 0,
        isCurrent: ws === viewedWeek,
        hasPlan,
        hasData: false,
      };
    }
    let bestTop: EnrichedSet | null = null;
    let maxE1rm: number | null = null;
    let tonnage = 0;
    for (const item of list) {
      tonnage += item.set.loadKg * item.set.reps;
      if (item.set.loadKg > 0 && (!bestTop || isBetterTopSet(item.set, bestTop.set))) {
        bestTop = item;
      }
      if (item.e1rm !== null && (maxE1rm === null || item.e1rm > maxE1rm)) {
        maxE1rm = item.e1rm;
      }
    }
    return {
      weekStart: ws,
      label,
      weekNo,
      e1rm: maxE1rm,
      topKg: bestTop ? bestTop.set.loadKg : null,
      topReps: bestTop ? bestTop.set.reps : null,
      topRpe: bestTop && bestTop.rpePicked ? bestTop.set.rpe : null,
      sets: list.length,
      tonnageKg: Math.round(tonnage),
      isCurrent: ws === viewedWeek,
      hasPlan,
      hasData: true,
    };
  };

  // 建立趨勢點：有週期時涵蓋目前週期全部週次 W1..W{weeks}；無週期時退回所有可用週次
  let trendMode: "cycle" | "all-available";
  let trendPoints: ExerciseTrendPoint[];
  if (pickedCycle) {
    trendMode = "cycle";
    trendPoints = Array.from({ length: pickedCycle.weeks }, (_, i) => {
      const ws = addDays(pickedCycle.startWeek, i * 7);
      const hasAnyDayInWeek = datesByWeek.has(ws) || plannedWeeksSet.has(ws);
      return summarizeWeekPoint(ws, `W${i + 1}`, i + 1, hasAnyDayInWeek);
    });
  } else {
    trendMode = "all-available";
    const availableWeeks = [...new Set([...setsByWeek.keys(), ...plannedWeeksSet])].sort((a, b) =>
      a.localeCompare(b),
    );
    trendPoints = availableWeeks.map((ws) =>
      summarizeWeekPoint(ws, mdLabel(ws), null, plannedWeeksSet.has(ws)),
    );
  }

  // 最佳 e1RM（優先以目前週期／可用趨勢範圍內最高值，並附帶上週值與變化）
  let bestVal: number | null = null;
  let bestWeekLabel: string | null = null;
  for (const pt of trendPoints) {
    if (pt.e1rm !== null && (bestVal === null || pt.e1rm >= bestVal)) {
      bestVal = pt.e1rm;
      bestWeekLabel = pt.label;
    }
  }
  const maxE1rmOf = (list: EnrichedSet[]): number | null => {
    let m: number | null = null;
    for (const x of list) if (x.e1rm !== null && (m === null || x.e1rm > m)) m = x.e1rm;
    return m;
  };
  const lastWeekE1rm = maxE1rmOf(rawLastWeek);
  const prevWeekE1rm = maxE1rmOf(rawPrevPrev);
  const e1rmDeltaKg =
    lastWeekE1rm !== null && prevWeekE1rm !== null ? r1(lastWeekE1rm - prevWeekE1rm) : null;

  // 本週處方（可能在一週出現多天）
  const currentPrescriptions: ExerciseCurrentPrescription[] = (rxsByWeek.get(viewedWeek) ?? [])
    .map((p) => {
      const day = dayById.get(p.dayId)!;
      return {
        dayNo: dayNoOf(day.date),
        date: day.date,
        dayTitle: displayDayTitle(day.title),
        isMain: p.isMain,
        sets: p.sets,
        reps: p.reps,
        effort: p.effort ?? "rpe",
        targetRpe: p.targetRpe,
        targetRir: p.targetRir,
        loadMinKg: p.loadMinKg,
        loadMaxKg: p.loadMaxKg,
        plannedKg: p.plannedKg,
        scheme: p.scheme,
        topSetReps: p.topSetReps,
        backoffPct: p.backoffPct,
        backoffRpe: p.backoffRpe,
        note: p.note,
        warmup: p.warmup,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.dayNo - b.dayNo);

  const completedWeeks = trendPoints.filter((p) => p.hasData).length;
  const plannedWeeks = trendPoints.length;

  return {
    studentId,
    studentName: student.name,
    exercise: cleanExercise,
    matchedExercise,
    week: viewedWeek,
    lastWeekStart,
    lastWeekLabel: weekLabel(lastWeekStart),
    prevWeekLabel: weekLabel(prevPrevWeekStart),
    currentWeekLabel: weekLabel(viewedWeek),
    cycle: pickedCycle
      ? {
          id: pickedCycle.id,
          name: pickedCycle.name,
          startWeek: pickedCycle.startWeek,
          weeks: pickedCycle.weeks,
          currentWeekNo: viewedCycleHit?.cycle.id === pickedCycle.id ? viewedCycleHit.weekNo : null,
        }
      : null,
    lastWeekSets,
    lastWeekTotals: {
      sets: lwTotals.sets,
      tonnageKg: lwTotals.tonnageKg,
      prevSets: ppTotals ? ppTotals.sets : null,
      prevTonnageKg: ppTotals ? ppTotals.tonnageKg : null,
      setsDelta,
      tonnageDeltaKg,
      tonnageDeltaPct,
    },
    bestE1rm: {
      value: bestVal,
      weekLabel: bestWeekLabel,
      lastWeekValue: lastWeekE1rm,
      prevWeekValue: prevWeekE1rm,
      deltaKg: e1rmDeltaKg,
    },
    trend: {
      mode: trendMode,
      points: trendPoints,
      completedWeeks,
      plannedWeeks,
    },
    currentPrescriptions,
    hasAnyHistory: setsByWeek.size > 0,
  };
}
