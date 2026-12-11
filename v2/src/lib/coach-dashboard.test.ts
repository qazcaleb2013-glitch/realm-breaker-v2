import { describe, expect, it } from "vitest";
import { compareMetric } from "@/lib/coach-dashboard";
import type { Readiness } from "@/lib/types";

const row = (date: string, p: Partial<Readiness>): Readiness => ({
  id: date, studentId: "s", date, sleepHours: null, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null, ...p,
});

describe("compareMetric", () => {
  // 本週從 2026-12-07（週一）開始，今天 12-09
  const rows = [
    row("2026-11-30", { sleepHours: 8, restingHr: 55, bodyweightKg: 80 }),
    row("2026-12-02", { sleepHours: 8, restingHr: 55, bodyweightKg: 80 }),
    row("2026-12-07", { sleepHours: 6, restingHr: 60, bodyweightKg: 82 }),
    row("2026-12-08", { sleepHours: 6.5, restingHr: 59, bodyweightKg: 82 }),
    row("2026-12-10", { sleepHours: 12 }), // 未來日不算
  ];
  it("higher-is-better metric dropping is worse", () => {
    const c = compareMetric(rows, "sleepHours", "2026-12-07", "2026-12-09");
    expect(c.thisWeek).toBe(6.3);
    expect(c.lastWeek).toBe(8);
    expect(c.change).toBe("worse");
  });
  it("lower-is-better metric rising is worse", () => {
    expect(compareMetric(rows, "restingHr", "2026-12-07", "2026-12-09").change).toBe("worse");
  });
  it("neutral metric never judged", () => {
    expect(compareMetric(rows, "bodyweightKg", "2026-12-07", "2026-12-09").change).toBe("same");
  });
  it("missing data is unknown", () => {
    expect(compareMetric(rows, "hrv", "2026-12-07", "2026-12-09").change).toBe("unknown");
  });
});
