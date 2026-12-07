import { describe, expect, it } from "vitest";
import { rpeAccuracy, rpeVerdict } from "./rpe-accuracy";
import type { Database } from "./types";

describe("rpeAccuracy", () => {
  it("averages planned vs reported", () => {
    const db = {
      exerciseLibrary: [], students: [{ id: "s" }],
      prescriptions: [{ id: "r", studentId: "s", exercise: "深蹲", isMain: true, targetRpe: 8 }],
      sets: [7, 7, 7, 7.5].map((rpe, i) => ({ id: `x${i}`, studentId: "s", prescriptionId: "r", isWorking: true, rpe, at: "2026-12-05T10:00:00Z" })),
    } as unknown as Database;
    expect(rpeAccuracy(db, "s", "2026-12-07")).toEqual([{ lift: "squat", planned: 8, reported: 7.1, diff: -0.9, sets: 4 }]);
    expect(rpeVerdict(-0.9).tone).toBe("low");
    expect(rpeVerdict(0.2).tone).toBe("ok");
  });
});
