import type { SetLog } from "@/lib/domain";
import { estimateE1rm, mainLiftOf } from "@/lib/progress/analytics";

export interface SummaryLift {
  prescription: { exercise: string; isMainLift: boolean; defaultSets: number };
  sets: Pick<SetLog, "isWorkingSet" | "loadKg" | "reps" | "rpe">[];
  acceptedEarlyStop: boolean;
}

export interface TodayE1rm {
  exercise: string;
  kg: number;
}

export interface TodaySummary {
  exercisesDone: number;
  exercisesTotal: number;
  workingDone: number;
  workingTarget: number;
  /** 0–100。提前停組的動作算達成該動作的目標組數。 */
  percent: number;
  allComplete: boolean;
  loggedSets: number;
  warmupSets: number;
  /** 正式組噸位（重量 × 次數），四捨五入到 0.1 kg。 */
  volumeKg: number;
  avgRpe: number | null;
  e1rms: TodayE1rm[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function bestE1rm(exercise: string, sets: SummaryLift["sets"]): number | null {
  let best: number | null = null;
  for (const set of sets) {
    if (!set.isWorkingSet) continue;
    const estimated = estimateE1rm(set.loadKg, set.reps, set.rpe, exercise);
    if (estimated == null) continue;
    best = best == null ? estimated : Math.max(best, estimated);
  }
  return best;
}

export function liftWorkingDone(lift: SummaryLift): number {
  return lift.sets.filter((set) => set.isWorkingSet).length;
}

export function liftMinimumDone(lift: SummaryLift): boolean {
  if (lift.acceptedEarlyStop) return true;
  const target = Math.max(0, lift.prescription.defaultSets);
  return liftWorkingDone(lift) >= target;
}

export function summarizeToday(lifts: SummaryLift[]): TodaySummary {
  let workingDone = 0;
  let workingTarget = 0;
  let capped = 0;
  let loggedSets = 0;
  let warmupSets = 0;
  let volume = 0;
  let rpeSum = 0;
  let rpeCount = 0;
  let exercisesDone = 0;
  const e1rms: TodayE1rm[] = [];

  for (const lift of lifts) {
    const target = Math.max(0, lift.prescription.defaultSets);
    const done = liftWorkingDone(lift);
    const complete = liftMinimumDone(lift);
    workingTarget += target;
    workingDone += done;
    capped += complete ? target : Math.min(done, target);
    if (complete) exercisesDone += 1;
    for (const set of lift.sets) {
      loggedSets += 1;
      if (!set.isWorkingSet) {
        warmupSets += 1;
        continue;
      }
      volume += set.loadKg * set.reps;
      if (set.rpe > 0) {
        rpeSum += set.rpe;
        rpeCount += 1;
      }
    }
    const keyLift = lift.prescription.isMainLift || mainLiftOf(lift.prescription.exercise) != null;
    const estimated = keyLift ? bestE1rm(lift.prescription.exercise, lift.sets) : null;
    if (estimated != null) e1rms.push({ exercise: lift.prescription.exercise, kg: estimated });
  }

  const exercisesTotal = lifts.length;
  const allComplete = exercisesTotal > 0 && exercisesDone === exercisesTotal;
  const percent = workingTarget === 0 ? (allComplete ? 100 : 0) : Math.round((capped / workingTarget) * 100);

  return {
    exercisesDone,
    exercisesTotal,
    workingDone,
    workingTarget,
    percent,
    allComplete,
    loggedSets,
    warmupSets,
    volumeKg: round1(volume),
    avgRpe: rpeCount === 0 ? null : round1(rpeSum / rpeCount),
    e1rms,
  };
}
