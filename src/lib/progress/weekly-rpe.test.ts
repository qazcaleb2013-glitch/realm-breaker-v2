import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { buildProgress } from "@/lib/progress/payload";

function db(): Database {
  return {
    users: [],
    students: [{ id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 80, progressionRule: "B", active: true }],
    coaches: [{ id: "c1", name: "King" }],
    days: [{ id: "d1", studentId: "s1", coachId: "c1", date: "2026-11-04", blockName: "b", phase: "base_strength", weekNo: 2, dayNo: 1, isD2Day: false, earlyStopAcceptedIds: [] }],
    prescriptions: [{
      id: "p1", dayId: "d1", studentId: "s1", exercise: "低槓深蹲", cue: "", order: 1, isMainLift: true,
      defaultSets: 3, reps: 5, loadRangeMinKg: 100, loadRangeMaxKg: 110, maxExtraSets: 0, volumeMode: "anchored",
      scheme: "standard", targetRpe: 8, plannedLoadKg: 105, previousLoadKg: null,
    }],
    setLogs: [
      { id: "w", prescriptionId: "p1", studentId: "s1", setNo: 0, isWorkingSet: false, loadKg: 60, reps: 5, rpe: 5, qualityOk: null, note: "", completedAt: "2026-11-04T01:00:00.000Z" },
      { id: "a", prescriptionId: "p1", studentId: "s1", setNo: 1, isWorkingSet: true, loadKg: 100, reps: 5, rpe: 9, qualityOk: null, note: "", completedAt: "2026-11-04T01:10:00.000Z" },
    ],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

describe("weekly rpe gap", () => {
  it("ignores warmups and averages working sets against the target", () => {
    const payload = buildProgress(db(), "s1");
    expect(payload.weeklyRpe).toEqual([{ weekStart: "2026-11-02", gap: 1 }]);
    expect(payload.phaseKey).toBe("base_strength");
  });
});
