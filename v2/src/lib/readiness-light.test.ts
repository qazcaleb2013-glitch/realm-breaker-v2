import { describe, expect, it } from "vitest";
import { readinessLight } from "./readiness-light";
import type { Readiness } from "./types";

const r = (date: string, o: Partial<Readiness>) => ({ date, sleepHours: null, hrv: null, restingHr: null, soreness: null, stress: null, ...o } as Readiness);

describe("readinessLight", () => {
  const base = [r("2026-12-01", { sleepHours: 7.5, hrv: 70 }), r("2026-12-02", { sleepHours: 7.5, hrv: 70 })];
  it("null without today", () => expect(readinessLight(base, "2026-12-07")).toBeNull());
  it("green", () => expect(readinessLight([...base, r("2026-12-07", { sleepHours: 7.5, hrv: 72 })], "2026-12-07")?.color).toBe("green"));
  it("yellow / red", () => {
    expect(readinessLight([...base, r("2026-12-07", { sleepHours: 5.5 })], "2026-12-07")?.color).toBe("yellow");
    expect(readinessLight([...base, r("2026-12-07", { sleepHours: 5.5, hrv: 55, soreness: 4 })], "2026-12-07")?.reasons.length).toBe(3);
  });
});
