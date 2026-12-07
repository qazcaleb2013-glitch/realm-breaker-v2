import { describe, expect, it } from "vitest";
import { bodyweightStatus } from "./bodyweight";
import { addDays } from "./dates";
import type { Database } from "./types";

describe("bodyweightStatus", () => {
  it("averages, rate and projection", () => {
    const today = "2026-12-07";
    const readiness = Array.from({ length: 21 }, (_, i) => ({ studentId: "s", date: addDays(today, -20 + i), bodyweightKg: 86 - i * 0.1 }));
    const db = { readiness, competitions: [{ studentId: "s", name: "賽", date: addDays(today, 28), weightClass: "83" }] } as unknown as Database;
    const r = bodyweightStatus(db, "s", today);
    expect(r.avg7).toBe(84.3);
    expect(r.perWeek).toBe(-0.7);
    expect(r.comp?.diff).toBe(1.3);
    expect(r.comp?.projected).toBe(81.5);
  });
});
