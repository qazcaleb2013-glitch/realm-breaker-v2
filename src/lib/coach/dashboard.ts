import { activeCoachStudents } from "@/lib/coach-overview";
import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { Database, MainLift, Prescription, ReadinessEntry, SetLog, TrainingDay } from "@/lib/domain";
import { todayInTaipei } from "@/lib/labels";
import { unansweredCount } from "@/lib/discussion";
import { resolveStudentSheetUrl } from "@/lib/student-sheets";
import {
  LIFT_LABEL,
  MAIN_LIFTS,
  flattenSets,
  liftFamilyOf,
  weeklyBestE1rm,
  weeklyVolume,
  type WeeklyE1rm,
  type WeeklyVolume,
} from "@/lib/progress/analytics";
import {
  average,
  combineSignals,
  judgeHrv,
  judgeRpeBias,
  judgeSleep,
  judgeWeightChange,
  type Lamp,
  type Signal,
} from "@/lib/coach/status";
import { STATUS_THRESHOLDS } from "@/lib/coach/status-thresholds";

export interface E1rmDelta {
  lift: MainLift;
  label: string;
  deltaKg: number | null;
}

export interface CoachStudentSummary {
  id: string;
  name: string;
  sheetUrl: string | null;
  lamp: Lamp;
  weekDone: number;
  weekPlanned: number;
  rpeBias: number | null;
  e1rmDelta: E1rmDelta[];
  reasons: string[];
  /** 學生提問後教練還沒回覆的則數 */
  unanswered: number;
}

export interface SetPoint {
  loadKg: number;
  reps: number;
  rpe: number;
}

export interface ProgressionRow {
  lift: MainLift;
  label: string;
  exercise: string;
  target: SetPoint | null;
  actual: SetPoint | null;
  /** 保留欄位，v2 不計算下週建議重量。 */
  nextWeekKg: null;
}

export interface DayPoint {
  date: string;
  hrv: number | null;
  sleep: number | null;
  weight: number | null;
  rpeBias: number | null;
}

export interface CoachStudentDetail {
  studentId: string;
  sheetUrl: string | null;
  signals: { hrv: Signal; sleep: Signal; rpe: Signal; weight: Signal };
  reasons: string[];
  progression: ProgressionRow[];
  days: DayPoint[];
  baseline: { hrv: number | null; sleep: number | null; weight: number | null };
  weeklyVolume: WeeklyVolume[];
  weight: { date: string; kg: number }[];
  grip: { date: string; kg: number }[];
  waist: { date: string; cm: number }[];
  e1rm: WeeklyE1rm[];
  note: { date: string; text: string } | null;
  mismatches: { date: string; exercise: string; message: string }[];
  replies: { id: string; date: string; dayNo: number; studentNote: string; coachReply: string }[];
  replyTotal: number;
}

export interface CoachBoardPayload {
  today: string;
  students: CoachStudentSummary[];
  detail: CoachStudentDetail | null;
}

const LAMP_RANK: Record<Lamp, number> = { red: 0, yellow: 1, green: 2, unknown: 3 };

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function datesEnding(today: string, count: number, includeToday: boolean): string[] {
  const end = includeToday ? today : addDays(today, -1);
  return Array.from({ length: count }, (_, index) => addDays(end, index - (count - 1)));
}

function readinessOn(rows: ReadinessEntry[], date: string): ReadinessEntry | undefined {
  return rows.find((row) => row.date === date);
}

function numOrNull(value: number | undefined | null): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function dayComplete(db: Database, day: TrainingDay): boolean {
  const prescriptions = db.prescriptions.filter((item) => item.dayId === day.id);
  if (prescriptions.length === 0) return false;
  return prescriptions.every((prescription) => {
    if (day.earlyStopAcceptedIds.includes(prescription.id)) return true;
    const working = db.setLogs.filter(
      (set) => set.prescriptionId === prescription.id && set.isWorkingSet,
    ).length;
    return working >= prescription.defaultSets;
  });
}

function setsFor(db: Database, prescriptionId: string): SetLog[] {
  return db.setLogs
    .filter((set) => set.prescriptionId === prescriptionId)
    .sort((a, b) => a.setNo - b.setNo);
}

function biasOf(sets: { rpe: number; target: number }[]): number | null {
  const usable = sets.filter((set) => set.rpe > 0);
  if (usable.length === 0) return null;
  const mean = usable.reduce((sum, set) => sum + (set.rpe - set.target), 0) / usable.length;
  return round1(mean);
}

function progressionFor(db: Database, studentId: string, weekStart: string): ProgressionRow[] {
  const weekEnd = addDays(weekStart, 6);
  const days = db.days
    .filter((day) => day.studentId === studentId && day.date >= weekStart && day.date <= weekEnd)
    .sort((a, b) => a.date.localeCompare(b.date));
  const byLift = new Map<MainLift, { day: TrainingDay; prescription: Prescription; sets: SetLog[] }[]>();
  for (const day of days) {
    for (const prescription of db.prescriptions.filter((item) => item.dayId === day.id)) {
      const family = liftFamilyOf(prescription.exercise);
      if (family === "other") continue;
      const bucket = byLift.get(family) ?? [];
      bucket.push({ day, prescription, sets: setsFor(db, prescription.id) });
      byLift.set(family, bucket);
    }
  }
  return MAIN_LIFTS.flatMap((lift) => {
    const sessions = byLift.get(lift);
    if (!sessions || sessions.length === 0) return [];
    const withActual = sessions.flatMap((session) =>
      session.sets
        .filter((set) => set.isWorkingSet && set.loadKg > 0)
        .map((set) => ({ session, set })),
    );
    const best = withActual.sort((a, b) => b.set.loadKg - a.set.loadKg || b.set.reps - a.set.reps)[0];
    const latest = sessions[sessions.length - 1];
    const shown = best?.session ?? latest;
    return [
      {
        lift,
        label: LIFT_LABEL[lift],
        exercise: shown.prescription.exercise,
        target:
          shown.prescription.plannedLoadKg > 0
            ? {
                loadKg: shown.prescription.plannedLoadKg,
                reps: shown.prescription.reps,
                rpe: shown.prescription.targetRpe,
              }
            : null,
        actual: best
          ? { loadKg: best.set.loadKg, reps: best.set.reps, rpe: best.set.rpe }
          : null,
        nextWeekKg: null,
      },
    ];
  });
}

function e1rmDelta(weekly: WeeklyE1rm[], today: string): E1rmDelta[] {
  const thisWeek = isoWeekStart(today);
  const lastWeek = addDays(thisWeek, -7);
  const current = weekly.find((row) => row.weekStart === thisWeek);
  const previous = weekly.find((row) => row.weekStart === lastWeek);
  return MAIN_LIFTS.map((lift) => {
    const now = current?.[lift] ?? null;
    const before = previous?.[lift] ?? null;
    return {
      lift,
      label: LIFT_LABEL[lift],
      deltaKg: now != null && before != null ? round1(now - before) : null,
    };
  });
}

function summarizeStudent(db: Database, studentId: string, today: string): Omit<CoachStudentSummary, "id" | "name" | "sheetUrl"> & {
  signals: CoachStudentDetail["signals"];
  reasons: string[];
} {
  const weekStart = isoWeekStart(today);
  const weekEnd = addDays(weekStart, 6);
  const weekDays = db.days.filter(
    (day) => day.studentId === studentId && day.date >= weekStart && day.date <= weekEnd,
  );
  const readiness = db.readiness.filter((row) => row.studentId === studentId);
  const priorDates = datesEnding(today, STATUS_THRESHOLDS.baselineDays, false);
  const priorHrv = priorDates
    .map((date) => numOrNull(readinessOn(readiness, date)?.hrvMs))
    .filter((value): value is number => value != null);
  const todayRow = readinessOn(readiness, today);
  const yesterday = readinessOn(readiness, addDays(today, -1));
  const hrv = judgeHrv(numOrNull(todayRow?.hrvMs), priorHrv);
  const sleep = judgeSleep(numOrNull(todayRow?.sleepHours), numOrNull(yesterday?.sleepHours));

  const weekSets = weekDays.flatMap((day) =>
    db.prescriptions
      .filter((item) => item.dayId === day.id)
      .flatMap((prescription) =>
        setsFor(db, prescription.id)
          .filter((set) => set.isWorkingSet)
          .map((set) => ({ rpe: set.rpe, target: prescription.targetRpe })),
      ),
  );
  const rpeBias = biasOf(weekSets);
  const rpe = judgeRpeBias(rpeBias);

  const priorWeights = priorDates
    .map((date) => ({ date, kg: numOrNull(readinessOn(readiness, date)?.bodyweightKg) }))
    .filter((point): point is { date: string; kg: number } => point.kg != null);
  const todayWeight = numOrNull(todayRow?.bodyweightKg);
  const oldest = priorWeights[0];
  const changePct =
    todayWeight != null && oldest && oldest.kg > 0 ? ((todayWeight - oldest.kg) / oldest.kg) * 100 : null;
  const weight = priorWeights.length < STATUS_THRESHOLDS.minBaselineDays ? "skip" : judgeWeightChange(changePct);

  const reasons: string[] = [];
  const hrvBase = average(priorHrv);
  if ((hrv === "yellow" || hrv === "red") && todayRow && hrvBase) {
    reasons.push(`HRV 低 ${Math.round(((hrvBase - (todayRow.hrvMs ?? 0)) / hrvBase) * 100)}%`);
  }
  if ((sleep === "yellow" || sleep === "red") && todayRow && typeof todayRow.sleepHours === "number") {
    reasons.push(`睡 ${todayRow.sleepHours}h`);
  }
  if (rpe === "yellow" || rpe === "red") reasons.push("RPE 偏高");
  if ((weight === "yellow" || weight === "red") && changePct != null) reasons.push(`體重 ${round1(changePct)}%`);
  const newVideos = db.setLogs.filter((set) => set.studentId === studentId && set.video && !(set.video.comments ?? []).some((comment) => comment.role === "coach")).length;
  if (newVideos > 0) reasons.push(`新影片 ${newVideos}`);
  const unanswered = unansweredCount(db, studentId);
  if (unanswered > 0) reasons.push(`提問 ${unanswered}`);

  return {
    lamp: combineSignals([hrv, sleep, rpe, weight]),
    weekDone: weekDays.filter((day) => dayComplete(db, day)).length,
    weekPlanned: weekDays.length,
    rpeBias,
    e1rmDelta: e1rmDelta(weeklyBestE1rm(flattenSets(db, studentId)), today),
    reasons,
    unanswered,
    signals: { hrv, sleep, rpe, weight },
  };
}

function detailFor(db: Database, studentId: string, today: string, sheetUrl: string | null): CoachStudentDetail {
  const summary = summarizeStudent(db, studentId, today);
  const readiness = db.readiness
    .filter((row) => row.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const chartDates = datesEnding(today, STATUS_THRESHOLDS.baselineDays, true);
  const priorDates = datesEnding(today, STATUS_THRESHOLDS.baselineDays, false);
  const days: DayPoint[] = chartDates.map((date) => {
    const row = readinessOn(readiness, date);
    const day = db.days.find((item) => item.studentId === studentId && item.date === date);
    const pairs = day
      ? db.prescriptions
          .filter((item) => item.dayId === day.id)
          .flatMap((prescription) =>
            setsFor(db, prescription.id)
              .filter((set) => set.isWorkingSet)
              .map((set) => ({ rpe: set.rpe, target: prescription.targetRpe })),
          )
      : [];
    return {
      date,
      hrv: numOrNull(row?.hrvMs),
      sleep: numOrNull(row?.sleepHours),
      weight: numOrNull(row?.bodyweightKg),
      rpeBias: biasOf(pairs),
    };
  });
  const baselineOf = (pick: (row: ReadinessEntry) => number | null) =>
    average(
      priorDates
        .map((date) => readinessOn(readiness, date))
        .map((row) => (row ? pick(row) : null))
        .filter((value): value is number => value != null),
    );

  return {
    studentId,
    sheetUrl,
    signals: summary.signals,
    reasons: summary.reasons,
    progression: progressionFor(db, studentId, isoWeekStart(today)),
    days,
    baseline: {
      hrv: baselineOf((row) => numOrNull(row.hrvMs)),
      sleep: baselineOf((row) => numOrNull(row.sleepHours)),
      weight: baselineOf((row) => numOrNull(row.bodyweightKg)),
    },
    weeklyVolume: weeklyVolume(flattenSets(db, studentId)),
    weight: readiness.flatMap((row) => {
      const kg = numOrNull(row.bodyweightKg);
      return kg == null ? [] : [{ date: row.date, kg }];
    }),
    grip: readiness.flatMap((row) => {
      const kg = numOrNull(row.gripKg);
      return kg == null ? [] : [{ date: row.date, kg }];
    }),
    waist: readiness.flatMap((row) => {
      const cm = numOrNull(row.waistCm);
      return cm == null ? [] : [{ date: row.date, cm }];
    }),
    e1rm: weeklyBestE1rm(flattenSets(db, studentId)),
    note: latestNote(db, studentId),
    mismatches: mismatchesFor(db, studentId),
    replies: listReplyDays(db, studentId).days,
    replyTotal: db.days.filter((day) => day.studentId === studentId).length,
  };
}

function latestNote(db: Database, studentId: string): CoachStudentDetail["note"] {
  const day = db.days
    .filter((item) => item.studentId === studentId && item.studentNote?.trim())
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return day?.studentNote ? { date: day.date, text: day.studentNote } : null;
}

function mismatchesFor(db: Database, studentId: string): CoachStudentDetail["mismatches"] {
  return db.setLogs.flatMap((set) => {
    if (set.studentId !== studentId || !set.topCheck || set.topCheck.consistent) return [];
    const prescription = db.prescriptions.find((item) => item.id === set.prescriptionId);
    const day = prescription ? db.days.find((item) => item.id === prescription.dayId) : undefined;
    if (!prescription || !day) return [];
    return [{ date: day.date, exercise: prescription.exercise, message: set.topCheck.message }];
  });
}

export const REPLY_PAGE_SIZE = 20;

export function listReplyDays(
  db: Database,
  studentId: string,
  requested: { page?: number; date?: string | null } = {},
): { total: number; page: number; pageSize: number; matched: boolean; days: CoachStudentDetail["replies"] } {
  const all = db.days
    .filter((day) => day.studentId === studentId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.dayNo - a.dayNo);
  const pageSize = REPLY_PAGE_SIZE;
  const dateIndex = requested.date ? all.findIndex((day) => day.date === requested.date) : -1;
  const rawPage = dateIndex >= 0 ? Math.floor(dateIndex / pageSize) : requested.page ?? 0;
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(Math.max(0, rawPage), pages - 1);
  return {
    total: all.length,
    page,
    pageSize,
    matched: dateIndex >= 0,
    days: all.slice(page * pageSize, page * pageSize + pageSize).map((day) => ({
      id: day.id,
      date: day.date,
      dayNo: day.dayNo,
      studentNote: day.studentNote ?? "",
      coachReply: day.coachReply ?? "",
    })),
  };
}

export function buildCoachBoard(
  db: Database,
  coachId: string,
  today = todayInTaipei(),
  studentId: string | null = null,
): CoachBoardPayload {
  const students = activeCoachStudents(db, coachId).map((student) => {
    const summary = summarizeStudent(db, student.id, today);
    return {
      id: student.id,
      name: student.name,
      sheetUrl: resolveStudentSheetUrl(student),
      lamp: summary.lamp,
      weekDone: summary.weekDone,
      weekPlanned: summary.weekPlanned,
      rpeBias: summary.rpeBias,
      e1rmDelta: summary.e1rmDelta,
      reasons: summary.reasons,
      unanswered: summary.unanswered,
    };
  });
  students.sort((a, b) => LAMP_RANK[a.lamp] - LAMP_RANK[b.lamp] || a.name.localeCompare(b.name, "zh-Hant"));
  const selected = studentId ? students.find((student) => student.id === studentId) : undefined;
  if (studentId && !selected) throw new Error("找不到學員");
  return {
    today,
    students,
    detail: selected ? detailFor(db, selected.id, today, selected.sheetUrl) : null,
  };
}
