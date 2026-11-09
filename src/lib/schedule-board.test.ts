import { describe, expect, it } from "vitest";
import type { TrainingDay } from "@/lib/domain";
import { formatActual } from "@/lib/sheet-program";
import {
  assertOwnDay,
  bestMainE1rm,
  duplicateSetDecision,
  exerciseDone,
  historyFromSets,
  isPastComplete,
  mainVolumeKg,
  nextExerciseIndex,
  resultSummary,
  reviewTopSet,
  rpeDeviation,
  selectWeekDay,
  setEntryActions,
  suggestedMidpoint,
  weekDaysFor,
} from "@/lib/schedule-board";
import { dropPending, type PendingSet } from "@/lib/offline-queue";
import { videoRejectReason } from "@/lib/video-store";
import { sheetPreviousLine } from "@/lib/schedule-board";

function day(partial: Partial<TrainingDay> & Pick<TrainingDay, "id" | "date" | "dayNo">): TrainingDay {
  return {
    studentId: "stu",
    coachId: "coach",
    blockName: "強度",
    phase: "base_strength",
    weekNo: 2,
    isD2Day: false,
    earlyStopAcceptedIds: [],
    ...partial,
  };
}

describe("week selection", () => {
  const days = [
    day({ id: "d1", date: "2026-11-02", dayNo: 1 }),
    day({ id: "d2", date: "2026-11-04", dayNo: 2 }),
    day({ id: "d3", date: "2026-11-06", dayNo: 3 }),
    day({ id: "other", date: "2026-11-04", dayNo: 1, studentId: "other" }),
  ];

  it("lists this calendar week and defaults to today's session", () => {
    expect(weekDaysFor(days.filter((item) => item.studentId === "stu"), "2026-11-06").map((item) => item.dayNo)).toEqual([1, 2, 3]);
    expect(selectWeekDay(days.filter((item) => item.studentId === "stu"), "2026-11-06")?.id).toBe("d3");
    expect(selectWeekDay(days.filter((item) => item.studentId === "stu"), "2026-11-06", "d1")?.id).toBe("d1");
  });

  it("rejects another student's day and a day outside the week", () => {
    expect(() => assertOwnDay(days.find((item) => item.id === "other"), "stu")).toThrow("找不到這一堂");
    expect(() => selectWeekDay(days.filter((item) => item.studentId === "stu"), "2026-11-06", "missing")).toThrow("這一堂不在本週");
  });
});

describe("set completion", () => {
  it("auto-advances fixed sets and lets ranged sets decide", () => {
    expect(setEntryActions({ workingSets: 4, earlyStop: false, defaultSets: 4, maxExtraSets: 0, volumeMode: "anchored" })).toMatchObject({
      canLog: false,
      autoAdvance: true,
      showAdd: false,
    });
    expect(setEntryActions({ workingSets: 2, earlyStop: false, defaultSets: 2, maxExtraSets: 2, volumeMode: "capacity" })).toMatchObject({
      canLog: true,
      showAdd: true,
      showFinish: true,
      autoAdvance: false,
    });
    expect(exerciseDone({ workingSets: 2, earlyStop: false, defaultSets: 2, maxExtraSets: 2, volumeMode: "capacity" })).toBe(false);
    expect(exerciseDone({ workingSets: 2, earlyStop: true, defaultSets: 2, maxExtraSets: 2, volumeMode: "capacity" })).toBe(true);
    expect(nextExerciseIndex([true, false, false], 0)).toBe(1);
  });

  it("locks a completed past day and leaves today editable", () => {
    expect(isPastComplete({ date: "2026-11-05" }, "2026-11-06", true)).toBe(true);
    expect(isPastComplete({ date: "2026-11-05" }, "2026-11-06", false)).toBe(false);
    expect(isPastComplete({ date: "2026-11-06" }, "2026-11-06", true)).toBe(false);
  });
});

describe("warmup accounting", () => {
  const sets = [
    { exercise: "深蹲", isWorkingSet: false, loadKg: 60, reps: 5, rpe: 5, targetRpe: 8 },
    { exercise: "深蹲", isWorkingSet: true, loadKg: 140, reps: 5, rpe: 8, targetRpe: 8 },
  ];

  it("counts warmup volume and excludes it from e1RM, deviation, and sheet actual", () => {
    expect(mainVolumeKg([{ isMain: true, sets }])).toBe(60 * 5 + 140 * 5);
    expect(rpeDeviation(sets)).toBe(0);
    expect(bestMainE1rm(sets)?.kg).toBeGreaterThan(140);
    expect(formatActual(sets.filter((set) => set.isWorkingSet))).toBe("140 @8");
    expect(formatActual(sets.filter((set) => set.isWorkingSet))).not.toContain("60");
  });
});

describe("save idempotency, undo, and top-set check", () => {
  it("treats an identical double tap as the same set", () => {
    const incoming = { loadKg: 100, reps: 5, rpe: 8, isWorkingSet: true };
    expect(duplicateSetDecision(null, incoming)).toBe("new");
    expect(duplicateSetDecision(incoming, incoming)).toBe("same");
    expect(duplicateSetDecision(incoming, { ...incoming, rpe: 8.5 })).toBe("conflict");
  });

  it("undo removes only that offline set", () => {
    const queue = [
      { localId: "a", prescriptionId: "rx", setNo: 1 },
      { localId: "b", prescriptionId: "rx", setNo: 2 },
    ] as PendingSet[];
    expect(dropPending(queue, "a").map((item) => item.localId)).toEqual(["b"]);
  });

  it("stores a top-set check without changing the saved RPE", () => {
    const review = reviewTopSet(8, "grind", "4+");
    expect(review.rpe).toBe(8);
    expect(review.consistent).toBe(false);
    expect(reviewTopSet(8, "normal", "2-4").consistent).toBe(true);
  });
});

describe("sheet previous and video gate", () => {
  it("uses the sheet previous line before database history", () => {
    expect(sheetPreviousLine({ previousFromSheet: true, previousLoadKg: 175, previousRpe: 7.5, reps: 5 })?.text).toBe("175×5 @7.5");
    expect(sheetPreviousLine({ previousFromSheet: false, previousLoadKg: 175, previousRpe: 7.5, reps: 5 })).toBeNull();
  });

  it("rejects a video that is not the top set or is too large", () => {
    expect(videoRejectReason({ bytes: 10, type: "video/mp4", top: false })).toMatch(/頂組/);
    expect(videoRejectReason({ bytes: 13 * 1024 * 1024, type: "video/mp4", top: true })).toMatch(/12MB/);
    expect(videoRejectReason({ bytes: 100, type: "video/mp4", top: true })).toBeNull();
  });
});

describe("previous performance", () => {
  it("summarizes repeated sets and falls back to a single line", () => {
    expect(resultSummary([
      { isWorkingSet: true, loadKg: 135, reps: 5, rpe: 6.5 },
      { isWorkingSet: true, loadKg: 135, reps: 5, rpe: 7 },
      { isWorkingSet: true, loadKg: 135, reps: 5, rpe: 7 },
    ])).toBe("135×5 ×3 @6.5/7/7");
    expect(historyFromSets([{ isWorkingSet: false, loadKg: 60, reps: 5, rpe: 5 }])).toBeNull();
    expect(suggestedMidpoint({ loadRangeMinKg: 100, loadRangeMaxKg: 120, plannedLoadKg: 110, previousLoadKg: 90 })).toBe(110);
  });
});
