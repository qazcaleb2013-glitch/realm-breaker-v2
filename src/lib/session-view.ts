import { addDays, isoWeekStart } from "@/lib/date-utils";
import { rpeProfileFor } from "@/lib/rpe-calibration";
import type { LiftRpeProfile } from "@/lib/rpe-profile";
import { dayOrPlaceholder } from "@/lib/empty-day";
import type {
  AdjustmentDecision,
  AdjustmentStatus,
  CoachNotification,
  Database,
  Phase,
  Prescription,
  ReadinessEntry,
  SetLog,
  TrainingDay,
} from "@/lib/domain";
import { PHASE_LABEL, formatTaipeiDate, todayInTaipei } from "@/lib/labels";
import {
  RULE_VERSION,
  evaluateSession,
  recommendedNextSetLoad,
  type AdjustmentDraft,
  type RuleId,
  type VolumeMode,
} from "@/lib/rules/engine";

export interface AdjustmentView extends AdjustmentDraft {
  key: string;
  ruleIds: RuleId[];
  status: AdjustmentStatus;
  coachNotifiedAt: string | null;
}

export interface LiftView {
  prescription: Prescription;
  sets: SetLog[];
  adjustments: AdjustmentView[];
  nextSet: {
    setNo: number;
    loadKg: number;
    reps: number;
    rpe: number;
    isWorkingSet: boolean;
    isExtra: boolean;
  };
  acceptedEarlyStop: boolean;
  /** 上一次練這個動作的正式組（日期較早的最近一堂）。 */
  lastSession: { date: string; sets: { loadKg: number; reps: number; rpe: number }[] } | null;
  /** 蹲／推／拉（含變化式）才有：這位學員這一項的個人 RPE 量表。 */
  rpeProfile: LiftRpeProfile | null;
}

export interface WeekDayView {
  id: string;
  dayNo: number;
  date: string;
  /** 例：週五 */
  weekday: string;
  /** 例：11/6 */
  dateShort: string;
  done: boolean;
  isToday: boolean;
}

export interface TodayPayload {
  ruleVersion: string;
  student: {
    id: string;
    name: string;
    trainingAgeMonths: number;
    bodyweightKgBaseline: number;
  };
  coach: { id: string; name: string };
  coachNote: { text: string; updatedAt: string } | null;
  day: {
    id: string;
    date: string;
    dateLabel: string;
    blockName: string;
    phase: Phase;
    phaseLabel: string;
    weekNo: number;
    dayNo: number;
    isD2Day: boolean;
    /** false 代表學員還沒有任何訓練日，畫面上的是空白佔位。 */
    scheduled: boolean;
    isToday: boolean;
    isPast: boolean;
    /** 學生這一天的備註與教練回覆。 */
    studentNote: string;
    coachReply: string;
  };
  /** 這一堂所在的那一週（週一到週日）的所有訓練日。 */
  weekDays: WeekDayView[];
  readiness: Omit<ReadinessEntry, "id" | "studentId" | "date"> | null;
  lifts: LiftView[];
  notifications: CoachNotification[];
}

function decisionKey(prescriptionId: string, draft: AdjustmentDraft): string {
  return `${prescriptionId}:${draft.scope}:${draft.ruleId}`;
}

function statusFor(
  draft: AdjustmentDraft,
  decision: AdjustmentDecision | undefined,
): AdjustmentStatus {
  if (decision) return decision.status;
  return draft.scope === "next_session" ? "pending_review" : "applied";
}

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function weekdayOf(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `週${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}

function dayIsDone(db: Database, day: TrainingDay): boolean {
  const items = db.prescriptions.filter((item) => item.dayId === day.id);
  if (items.length === 0) return false;
  return items.every((item) => {
    if (day.earlyStopAcceptedIds.includes(item.id)) return true;
    const working = db.setLogs.filter((set) => set.prescriptionId === item.id && set.isWorkingSet).length;
    return working >= item.defaultSets;
  });
}

function weekDaysOf(db: Database, studentId: string, day: TrainingDay, today: string): WeekDayView[] {
  if (day.id.startsWith("empty-")) return [];
  const start = isoWeekStart(day.date);
  const end = addDays(start, 6);
  return db.days
    .filter((item) => item.studentId === studentId && item.date >= start && item.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.dayNo - b.dayNo)
    .map((item) => ({
      id: item.id,
      dayNo: item.dayNo,
      date: item.date,
      weekday: weekdayOf(item.date),
      dateShort: `${Number(item.date.slice(5, 7))}/${Number(item.date.slice(8, 10))}`,
      done: dayIsDone(db, item),
      isToday: item.date === today,
    }));
}

/** dayId 有給且屬於這位學員時顯示那一堂，否則照原本的規則挑「今天」。 */
export function buildStudentToday(db: Database, studentId: string, dayId?: string): TodayPayload {
  const student = db.students.find((item) => item.id === studentId);
  if (!student) throw new Error("找不到學員");
  const coach = db.coaches.find((item) => item.id === student.coachId);
  if (!coach) throw new Error("找不到教練");
  const today = todayInTaipei();
  const chosen = dayId ? db.days.find((item) => item.id === dayId && item.studentId === studentId) : undefined;
  const day = chosen ?? dayOrPlaceholder(db, studentId, student.coachId);

  const rawReadiness = db.readiness.find(
    (item) => item.studentId === studentId && item.date === day.date,
  );
  // Ignore legacy subjective-score entries from older data files.
  const readiness = rawReadiness && typeof rawReadiness.hrvMs === "number" ? rawReadiness : undefined;
  const prescriptions = db.prescriptions
    .filter((item) => item.dayId === day.id)
    .sort((a, b) => a.order - b.order);

  const lifts = prescriptions.map((prescription) =>
    buildLift(db, day, prescription, readiness),
  );

  return {
    ruleVersion: RULE_VERSION,
    student: {
      id: student.id,
      name: student.name,
      trainingAgeMonths: student.trainingAgeMonths,
      bodyweightKgBaseline: student.bodyweightKgBaseline,
    },
    coach: { id: coach.id, name: coach.name },
    coachNote: student.coachNote?.text ? { ...student.coachNote } : null,
    day: {
      id: day.id,
      date: day.date,
      dateLabel: formatTaipeiDate(day.date),
      blockName: day.blockName,
      phase: day.phase,
      phaseLabel: PHASE_LABEL[day.phase],
      weekNo: day.weekNo,
      dayNo: day.dayNo,
      isD2Day: day.isD2Day,
      scheduled: !day.id.startsWith("empty-"),
      isToday: day.date === today,
      isPast: day.date < today,
      studentNote: day.studentNote ?? "",
      coachReply: day.coachReply ?? "",
    },
    weekDays: weekDaysOf(db, studentId, day, today),
    readiness: readiness
      ? {
          hrvMs: readiness.hrvMs,
          restingHrBpm: readiness.restingHrBpm,
          bodyweightKg: readiness.bodyweightKg,
          sleepHours: readiness.sleepHours,
          waistCm: readiness.waistCm,
          gripKg: readiness.gripKg,
          note: readiness.note,
        }
      : null,
    lifts,
    notifications: db.notifications
      .filter((item) => item.studentId === studentId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
  };
}

function normalizePrescription(prescription: Prescription): Prescription {
  const stored = prescription.volumeMode as VolumeMode | undefined;
  return {
    ...prescription,
    volumeMode: stored === "anchored" ? "anchored" : "capacity",
  };
}

function buildLift(
  db: Database,
  day: TrainingDay,
  source: Prescription,
  readiness: ReadinessEntry | undefined,
): LiftView {
  const prescription = normalizePrescription(source);
  const sets = db.setLogs
    .filter((item) => item.prescriptionId === prescription.id)
    .sort((a, b) => a.setNo - b.setNo);
  const acceptedEarlyStop = day.earlyStopAcceptedIds.includes(prescription.id);
  const drafts = evaluateSession({
    prescription,
    sets,
    readinessAvg: null /* readiness is log-only */,
    previousLoadKg: prescription.previousLoadKg,
    isD2Day: day.isD2Day,
    acceptedEarlyStop,
  });
  const adjustments = drafts.map((draft) => {
    const key = decisionKey(prescription.id, draft);
    const decision = db.decisions.find((item) => item.key === key);
    const status = statusFor(draft, decision);
    return {
      ...draft,
      key,
      ruleIds: [draft.ruleId, ...draft.relatedRuleIds],
      status,
      coachNotifiedAt: decision?.coachNotifiedAt ?? null,
    };
  });
  const rejected = adjustments
    .filter((item) => item.status === "rejected_by_student")
    .map((item) => item.ruleId);
  const nextSetNo = sets.reduce((max, set) => Math.max(max, set.setNo), 0) + 1;
  return {
    prescription,
    sets,
    adjustments,
    acceptedEarlyStop,
    lastSession: lastSessionOf(db, day, prescription),
    rpeProfile: rpeProfileFor(db.students.find((student) => student.id === prescription.studentId), prescription.exercise),
    nextSet: {
      setNo: nextSetNo,
      loadKg: recommendedNextSetLoad(
        {
          prescription,
          sets,
          readinessAvg: null /* readiness is log-only */,
          previousLoadKg: prescription.previousLoadKg,
          isD2Day: day.isD2Day,
          acceptedEarlyStop,
        },
        drafts,
        rejected,
      ),
      reps: prescription.reps,
      rpe: prescription.targetRpe,
      isWorkingSet: true,
      isExtra: nextSetNo > prescription.defaultSets,
    },
  };
}

function lastSessionOf(db: Database, day: TrainingDay, prescription: Prescription): LiftView["lastSession"] {
  // 試算表「上次重量／上次RPE」欄優先於資料庫歷史。
  if (prescription.previousFromSheet && prescription.previousLoadKg != null && prescription.previousLoadKg > 0) {
    return {
      date: day.date,
      sets: [{ loadKg: prescription.previousLoadKg, reps: prescription.reps, rpe: prescription.previousRpe ?? 0 }],
    };
  }
  const earlier = db.days
    .filter((item) => item.studentId === day.studentId && item.date < day.date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.dayNo - a.dayNo);
  for (const previous of earlier) {
    const match = db.prescriptions.find(
      (item) => item.dayId === previous.id && item.exercise === prescription.exercise,
    );
    if (!match) continue;
    const sets = db.setLogs
      .filter((set) => set.prescriptionId === match.id && set.isWorkingSet)
      .sort((a, b) => a.setNo - b.setNo)
      .map((set) => ({ loadKg: set.loadKg, reps: set.reps, rpe: set.rpe }));
    if (sets.length > 0) return { date: previous.date, sets };
  }
  return null;
}

export function findAdjustment(view: TodayPayload, key: string) {
  for (const lift of view.lifts) {
    const adjustment = lift.adjustments.find((item) => item.key === key);
    if (adjustment) return { lift, adjustment };
  }
  return null;
}
