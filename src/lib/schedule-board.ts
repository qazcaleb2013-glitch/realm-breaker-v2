import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { Prescription, SetLog, TrainingDay } from "@/lib/domain";
import { pickScheduledDay } from "@/lib/empty-day";
import { formatKg } from "@/lib/labels";
import { estimateE1rm, liftFamilyOf } from "@/lib/progress/analytics";
import type { RirKey } from "@/lib/rpe-check";

import {
  RIR_KEYS,
  SPEED_KEYS,
  SPEED_LABEL,
  checkPersonalRpe,
  defaultRpeProfile,
  type LiftRpeProfile,
  type SpeedKey,
} from "@/lib/rpe-profile";

export type { SpeedKey };

/** 頂組確認的速度選項（標籤）。換算成 RPE 由個人量表決定。 */
export const SPEED_CHOICES: { key: SpeedKey; label: string; hint: string }[] = SPEED_KEYS.map((key) => ({
  key,
  label: SPEED_LABEL[key].short,
  hint: SPEED_LABEL[key].long,
}));

export function isRirKey(value: string): value is RirKey {
  return (RIR_KEYS as string[]).includes(value);
}

export function isSpeedKey(value: string): value is SpeedKey {
  return (SPEED_KEYS as string[]).includes(value);
}

/** 頂組確認只記速度和保留次數，不改已存的 RPE。用這位學員這一項的個人量表判斷。 */
export function reviewTopSet(
  savedRpe: number,
  speed: SpeedKey,
  rir: RirKey,
  profile: LiftRpeProfile = defaultRpeProfile("squat"),
  velocityMs: number | null = null,
) {
  const result = checkPersonalRpe(profile, { feel: savedRpe, speed, rir, velocityMs });
  return {
    speed,
    rir,
    consistent: result.consistent,
    verdict: result.verdict,
    message: result.message,
    rpe: savedRpe,
  };
}

export function weekDaysFor(days: TrainingDay[], today: string): TrainingDay[] {
  const real = days.filter((day) => !day.id.startsWith("empty-"));
  const start = isoWeekStart(today);
  const end = addDays(start, 6);
  const dated = real
    .filter((day) => day.date >= start && day.date <= end)
    .sort((a, b) => a.dayNo - b.dayNo || a.date.localeCompare(b.date));
  if (dated.length > 0) return dated;
  const anchor = pickScheduledDay(real, today);
  if (!anchor || anchor.weekNo <= 0) return anchor ? [anchor] : [];
  return real
    .filter((day) => day.weekNo === anchor.weekNo)
    .sort((a, b) => a.dayNo - b.dayNo || a.date.localeCompare(b.date));
}

export function maxSets(prescription: Pick<Prescription, "defaultSets" | "maxExtraSets" | "volumeMode">): number {
  if (prescription.volumeMode !== "capacity") return prescription.defaultSets;
  return prescription.defaultSets + Math.max(0, prescription.maxExtraSets);
}

export function exerciseDone(input: {
  workingSets: number;
  earlyStop: boolean;
  defaultSets: number;
  maxExtraSets: number;
  volumeMode: Prescription["volumeMode"];
}): boolean {
  if (input.earlyStop) return true;
  return input.workingSets >= maxSets(input);
}

export function setEntryActions(input: {
  workingSets: number;
  earlyStop: boolean;
  defaultSets: number;
  maxExtraSets: number;
  volumeMode: Prescription["volumeMode"];
}): { canLog: boolean; showAdd: boolean; showFinish: boolean; autoAdvance: boolean } {
  if (input.earlyStop) return { canLog: false, showAdd: false, showFinish: false, autoAdvance: true };
  const cap = maxSets(input);
  if (input.volumeMode !== "capacity") {
    const done = input.workingSets >= input.defaultSets;
    return { canLog: !done, showAdd: false, showFinish: false, autoAdvance: done };
  }
  const reachedMin = input.workingSets >= input.defaultSets;
  const reachedMax = input.workingSets >= cap;
  return {
    canLog: !reachedMax,
    showAdd: reachedMin && !reachedMax,
    showFinish: reachedMin && !reachedMax,
    autoAdvance: reachedMax,
  };
}

export function nextExerciseIndex(done: boolean[], from: number): number {
  for (let index = from + 1; index < done.length; index += 1) {
    if (!done[index]) return index;
  }
  for (let index = 0; index < from; index += 1) {
    if (!done[index]) return index;
  }
  return -1;
}

export function resultSummary(sets: Pick<SetLog, "isWorkingSet" | "loadKg" | "reps" | "rpe">[]): string {
  const working = sets.filter((set) => set.isWorkingSet && set.loadKg > 0);
  if (working.length === 0) return "";
  const load = working[0].loadKg;
  const reps = working[0].reps;
  const same = working.every((set) => set.loadKg === load && set.reps === reps);
  const rpe = working.map((set) => formatKg(set.rpe)).join("/");
  if (!same) {
    return working.map((set) => `${formatKg(set.loadKg)}×${set.reps} @${formatKg(set.rpe)}`).join(" · ");
  }
  const count = working.length > 1 ? ` ×${working.length}` : "";
  return `${formatKg(load)}×${reps}${count} @${rpe}`;
}

export function mainVolumeKg(
  lifts: { isMain: boolean; sets: Pick<SetLog, "loadKg" | "reps">[] }[],
): number {
  const total = lifts
    .filter((lift) => lift.isMain)
    .flatMap((lift) => lift.sets)
    .reduce((sum, set) => sum + set.loadKg * set.reps, 0);
  return Math.round(total * 10) / 10;
}

export function rpeDeviation(
  sets: { isWorkingSet: boolean; rpe: number; targetRpe: number }[],
): number | null {
  const working = sets.filter((set) => set.isWorkingSet && set.rpe > 0);
  if (working.length === 0) return null;
  const mean = working.reduce((sum, set) => sum + (set.rpe - set.targetRpe), 0) / working.length;
  return Math.round(mean * 10) / 10;
}

export function bestMainE1rm(
  sets: { exercise: string; isWorkingSet: boolean; loadKg: number; reps: number; rpe: number }[],
): { exercise: string; kg: number } | null {
  let best: { exercise: string; kg: number } | null = null;
  for (const set of sets) {
    if (!set.isWorkingSet || liftFamilyOf(set.exercise) === "other") continue;
    const kg = estimateE1rm(set.loadKg, set.reps, set.rpe, set.exercise);
    if (kg == null) continue;
    if (!best || kg > best.kg) best = { exercise: set.exercise, kg };
  }
  return best;
}

export function suggestedMidpoint(prescription: Pick<Prescription, "loadRangeMinKg" | "loadRangeMaxKg" | "plannedLoadKg" | "previousLoadKg">): number {
  const { loadRangeMinKg: min, loadRangeMaxKg: max } = prescription;
  if (min > 0 && max > 0) return Math.round(((min + max) / 2) * 10) / 10;
  if (prescription.plannedLoadKg > 0) return prescription.plannedLoadKg;
  return prescription.previousLoadKg ?? 0;
}

export function duplicateSetDecision(
  existing: { loadKg: number; reps: number; rpe: number; isWorkingSet: boolean } | null,
  incoming: { loadKg: number; reps: number; rpe: number; isWorkingSet: boolean },
): "new" | "same" | "conflict" {
  if (!existing) return "new";
  const same =
    existing.loadKg === incoming.loadKg &&
    existing.reps === incoming.reps &&
    existing.rpe === incoming.rpe &&
    existing.isWorkingSet === incoming.isWorkingSet;
  return same ? "same" : "conflict";
}

export function assertOwnDay(day: TrainingDay | undefined, studentId: string): TrainingDay {
  if (!day || day.studentId !== studentId || day.id.startsWith("empty-")) {
    throw new Error("找不到這一堂");
  }
  return day;
}

export function selectWeekDay(days: TrainingDay[], today: string, dayId?: string | null): TrainingDay | null {
  const week = weekDaysFor(days, today);
  if (week.length === 0) return null;
  if (dayId) {
    const found = week.find((day) => day.id === dayId);
    if (!found) throw new Error("這一堂不在本週");
    return found;
  }
  return week.find((day) => day.date === today) ?? week[0];
}

export function isPastComplete(
  day: Pick<TrainingDay, "date">,
  today: string,
  exercisesDone: boolean,
): boolean {
  return day.date < today && exercisesDone;
}

export interface HistoryLine {
  loadKg: number;
  reps: number;
  count: number;
  rpes: number[];
  text: string;
}

export function sheetPreviousLine(prescription: Pick<Prescription, "previousFromSheet" | "previousLoadKg" | "previousRpe" | "reps">): HistoryLine | null {
  if (!prescription.previousFromSheet || prescription.previousLoadKg == null || !(prescription.previousLoadKg > 0)) return null;
  const rpe = prescription.previousRpe;
  return {
    loadKg: prescription.previousLoadKg,
    reps: prescription.reps,
    count: 1,
    rpes: rpe != null && rpe > 0 ? [rpe] : [],
    text: rpe != null && rpe > 0 ? `${prescription.previousLoadKg}×${prescription.reps} @${rpe}` : `${prescription.previousLoadKg} kg`,
  };
}

export function historyFromSets(sets: Pick<SetLog, "isWorkingSet" | "loadKg" | "reps" | "rpe">[]): HistoryLine | null {
  const working = sets.filter((set) => set.isWorkingSet && set.loadKg > 0);
  if (working.length === 0) return null;
  const loadKg = working[0].loadKg;
  const reps = working[0].reps;
  const same = working.every((set) => set.loadKg === loadKg && set.reps === reps);
  if (!same) {
    return {
      loadKg: working[working.length - 1].loadKg,
      reps: working[working.length - 1].reps,
      count: working.length,
      rpes: working.map((set) => set.rpe),
      text: resultSummary(working),
    };
  }
  return {
    loadKg,
    reps,
    count: working.length,
    rpes: working.map((set) => set.rpe),
    text: resultSummary(working),
  };
}
