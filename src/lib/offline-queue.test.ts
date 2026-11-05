import { describe, expect, it } from "vitest";
import type { TodayPayload } from "@/lib/session-view";
import {
  applyPendingSets,
  isAlreadyLogged,
  isNetworkError,
  isPendingId,
  type PendingSet,
} from "./offline-queue";

function payload(): TodayPayload {
  return {
    student: { id: "s1" },
    lifts: [
      {
        prescription: { id: "squat", defaultSets: 3 },
        sets: [
          {
            id: "a",
            prescriptionId: "squat",
            studentId: "s1",
            setNo: 1,
            isWorkingSet: true,
            loadKg: 150,
            reps: 3,
            rpe: 7,
            qualityOk: null,
            note: "",
            completedAt: "2026-11-05T10:00:00.000Z",
          },
        ],
        nextSet: { setNo: 2, loadKg: 150, reps: 3, rpe: 8, isWorkingSet: true, isExtra: false },
      },
      {
        prescription: { id: "bench", defaultSets: 4 },
        sets: [],
        nextSet: { setNo: 1, loadKg: 100, reps: 5, rpe: 7, isWorkingSet: true, isExtra: false },
      },
    ],
  } as unknown as TodayPayload;
}

function pending(partial: Partial<PendingSet>): PendingSet {
  return {
    localId: "x",
    studentId: "s1",
    prescriptionId: "squat",
    setNo: 2,
    isWorkingSet: true,
    loadKg: 155,
    reps: 3,
    rpe: 8,
    qualityOk: null,
    note: "",
    completedAt: "2026-11-05T10:05:00.000Z",
    ...partial,
  };
}

describe("applyPendingSets", () => {
  it("returns the same payload when nothing is queued", () => {
    const base = payload();
    expect(applyPendingSets(base, [])).toBe(base);
  });

  it("appends queued sets and advances the next set", () => {
    const result = applyPendingSets(payload(), [pending({}), pending({ localId: "y", setNo: 3 })]);
    const squat = result.lifts[0];
    expect(squat.sets.map((set) => set.id)).toEqual(["a", "pending-x", "pending-y"]);
    expect(squat.nextSet).toMatchObject({ setNo: 4, loadKg: 155, isExtra: true });
    expect(result.lifts[1].sets).toEqual([]);
  });

  it("ignores queued sets from another student", () => {
    const base = payload();
    expect(applyPendingSets(base, [pending({ studentId: "s2" })])).toBe(base);
  });

  it("does not duplicate a set the server already has", () => {
    const result = applyPendingSets(payload(), [pending({ setNo: 1 })]);
    expect(result.lifts[0].sets).toHaveLength(1);
  });
});

describe("error helpers", () => {
  it("classifies errors", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new Error("請填寫重量"))).toBe(false);
    expect(isAlreadyLogged(new Error("這一組已經記錄過了"))).toBe(true);
    expect(isPendingId("pending-1")).toBe(true);
    expect(isPendingId("abc")).toBe(false);
  });
});
