import { describe, expect, it } from "vitest";
import { readinessSummaryLine } from "./readiness-summary";

describe("readinessSummaryLine", () => {
  it("leads with sleep and the metrics the daily page already stores", () => {
    expect(
      readinessSummaryLine({
        sleepHours: 7.5,
        hrvMs: 62,
        restingHrBpm: 56,
        bodyweightKg: 78.4,
      }),
    ).toBe("睡眠 7.5h · HRV 62 · 心跳 56 · 體重 78.4kg");
  });

  it("includes steps when that field is already on the record", () => {
    expect(
      readinessSummaryLine({
        sleepHours: 7.5,
        hrvMs: 62,
        restingHrBpm: 56,
        bodyweightKg: 78.4,
        steps: 8000,
      }),
    ).toBe("睡眠 7.5h · 步數 8,000 · HRV 62 · 心跳 56 · 體重 78.4kg");
  });
});
