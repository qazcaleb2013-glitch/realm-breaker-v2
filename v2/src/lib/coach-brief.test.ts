import { describe, expect, it } from "vitest";
import { studentBrief } from "./coach-brief";
import { addDays } from "./dates";
import type { Database } from "./types";

const base = { days: [], sets: [], prescriptions: [], competitions: [], students: [], exercises: [] };
describe("studentBrief", () => {
  const today = "2026-12-09";
  it("asks for more data when empty", () => {
    const b = studentBrief({ ...base, readiness: [] } as unknown as Database, "s", "A", today);
    expect(b.signals).toBe(0);
    expect(b.headline).toContain("資料太少");
    expect(b.suggestions).toEqual([]);
  });
  it("prioritises recovery when fatigue risk is high", () => {
    const readiness = Array.from({ length: 28 }, (_, i) => {
      const recent = i >= 21;
      return { studentId: "s", date: addDays(today, -27 + i), sleepHours: recent ? 5 : 7.5, hrv: recent ? 50 : 70, soreness: recent ? 5 : 2, stress: null, bodyweightKg: null };
    });
    const b = studentBrief({ ...base, readiness } as unknown as Database, "s", "A", today);
    expect(b.headline).toContain("恢復");
    expect(b.suggestions[0].text).toMatch(/加重|減量/);
  });
});
