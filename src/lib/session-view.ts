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
import { PHASE_LABEL, formatTaipeiDate } from "@/lib/labels";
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
  };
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

export function buildStudentToday(db: Database, studentId: string): TodayPayload {
  const student = db.students.find((item) => item.id === studentId);
  if (!student) throw new Error("找不到學員");
  const coach = db.coaches.find((item) => item.id === student.coachId);
  if (!coach) throw new Error("找不到教練");
  const day = dayOrPlaceholder(db, studentId, student.coachId);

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
    },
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

export function findAdjustment(view: TodayPayload, key: string) {
  for (const lift of view.lifts) {
    const adjustment = lift.adjustments.find((item) => item.key === key);
    if (adjustment) return { lift, adjustment };
  }
  return null;
}
