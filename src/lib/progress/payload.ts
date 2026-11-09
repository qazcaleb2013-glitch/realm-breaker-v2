import { daysUntil } from "@/lib/calendar/competitions";
import { isoWeekStart } from "@/lib/date-utils";
import { dayOrPlaceholder } from "@/lib/empty-day";
import type { Database, LiftBaseline } from "@/lib/domain";
import { PHASE_LABEL, todayInTaipei } from "@/lib/labels";
import {
  assessSteadyState,
  flattenSets,
  liftWindowDeltas,
  MAIN_LIFTS,
  phaseScores,
  sessionLoads,
  sumTotal,
  weeklyBestE1rm,
  weeklyVolume,
  type LiftNumbers,
  type LiftWindowDelta,
  type PhaseScore,
  type SessionLoad,
  type SteadyStateAssessment,
  type WeeklyE1rm,
  type WeeklyVolume,
} from "@/lib/progress/analytics";

export interface ProgressPayload {
  student: { name: string; bodyweightKg: number; latestBodyweightKg: number | null; historyNote: string | null };
  current: { blockName: string; phase: string; weekNo: number; dayNo: number; date: string };
  baselines: { lifts: LiftBaseline[]; total: number | null; date: string | null; source: string | null };
  current1rm: LiftNumbers & { total: number | null };
  phases: PhaseScore[];
  steadyState: SteadyStateAssessment;
  weeklyVolume: WeeklyVolume[];
  sessions: SessionLoad[];
  weeklyE1rm: WeeklyE1rm[];
  /** 畫面上這段每週 e1RM 的頭尾變化。 */
  liftDeltas: LiftWindowDelta[];
  /** 賽事，用來在曲線上標比賽週，並連到行事曆。 */
  meets: { date: string; name: string; weekStart: string; daysLeft: number }[];
}

export function buildProgress(db: Database, studentId: string, today = todayInTaipei()): ProgressPayload {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) throw new Error("找不到學員");
  const day = dayOrPlaceholder(db, studentId, student.coachId);

  const sets = flattenSets(db, studentId);
  const baselines = (db.baselines ?? []).filter((b) => b.studentId === studentId);
  const baselineNumbers: LiftNumbers = { squat: null, bench: null, deadlift: null };
  for (const b of baselines) baselineNumbers[b.lift] = b.kg;

  const weekly = weeklyBestE1rm(sets);
  const steadyState = assessSteadyState({
    weekly,
    baselines,
    phase: day.phase,
    weekInPhase: day.weekNo,
  });
  const current1rm: LiftNumbers = { squat: null, bench: null, deadlift: null };
  for (const lift of MAIN_LIFTS) {
    current1rm[lift] = steadyState.lifts.find((l) => l.lift === lift)?.recentBest ?? null;
  }
  const latestBw = [...db.readiness]
    .filter((r) => r.studentId === studentId && typeof r.bodyweightKg === "number")
    .sort((a, b) => b.date.localeCompare(a.date))[0];

  return {
    student: {
      name: student.name,
      bodyweightKg: student.bodyweightKgBaseline,
      latestBodyweightKg: latestBw?.bodyweightKg || null,
      historyNote: student.historyNote ?? null,
    },
    current: {
      blockName: day.blockName,
      phase: PHASE_LABEL[day.phase],
      weekNo: day.weekNo,
      dayNo: day.dayNo,
      date: day.date,
    },
    baselines: {
      lifts: baselines,
      total: sumTotal(baselineNumbers),
      date: baselines[0]?.date ?? null,
      source: baselines[0]?.source ?? null,
    },
    current1rm: { ...current1rm, total: sumTotal(current1rm) },
    phases: phaseScores(sets),
    steadyState,
    weeklyVolume: weeklyVolume(sets),
    sessions: sessionLoads(sets),
    weeklyE1rm: weekly,
    liftDeltas: liftWindowDeltas(weekly, sets),
    meets: (db.competitions ?? [])
      .filter((meet) => meet.studentId === studentId)
      .map((meet) => ({
        date: meet.date,
        name: meet.name,
        weekStart: isoWeekStart(meet.date),
        daysLeft: daysUntil(meet.date, today),
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
