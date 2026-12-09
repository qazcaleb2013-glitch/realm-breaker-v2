import { describe, expect, it } from "vitest";
import { applyDeload, deloadAdvice } from "./deload";
import type { Database } from "./types";

describe("deload", () => {
  it("applies 60% to unlogged main", () => {
    const db = { days: [{ id: "d", studentId: "s", date: "2026-12-08" }], sets: [],
      prescriptions: [{ id: "a", dayId: "d", isMain: true, sets: 5, note: "" }, { id: "b", dayId: "d", isMain: false, sets: 3, note: "" }] } as unknown as Database;
    expect(applyDeload(db, "s", "2026-12-07")).toBe(1);
    expect(db.prescriptions[0].sets).toBe(3);
    expect(db.prescriptions[1].sets).toBe(3);
  });
  it("needs two signals", () => {
    const db = { days: [], sets: [], prescriptions: [], readiness: [], exerciseLibrary: [], students: [] } as unknown as Database;
    expect(deloadAdvice(db, "s", "2026-12-07").suggest).toBe(false);
  });
});
