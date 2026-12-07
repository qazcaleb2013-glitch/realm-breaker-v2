import { describe, expect, it } from "vitest";
import { riskProfile } from "./risk";
import { addDays } from "./dates";
import type { Database } from "./types";

describe("riskProfile", () => {
  const today = "2026-12-09";
  it("high when sleep short and HRV dropped", () => {
    const readiness = Array.from({ length: 28 }, (_, i) => {
      const date = addDays(today, -27 + i); const recent = i >= 21;
      return { studentId: "s", date, sleepHours: recent ? 5.5 : 7.5, hrv: recent ? 52 : 70, soreness: recent ? 4 : 2, stress: null };
    });
    const db = { readiness, days: [], sets: [], prescriptions: [] } as unknown as Database;
    const r = riskProfile(db, "s", "A", today);
    expect(r.level).toBe("high");
    expect(r.axes.sleep).toBeGreaterThan(70);
    expect(r.reasons.length).toBeGreaterThan(0);
  });
  it("null with no data", () => {
    const db = { readiness: [], days: [], sets: [], prescriptions: [] } as unknown as Database;
    expect(riskProfile(db, "s", "A", today).score).toBeNull();
  });
});
