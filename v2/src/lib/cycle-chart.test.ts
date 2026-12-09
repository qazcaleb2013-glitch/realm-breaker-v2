import { describe, expect, it } from "vitest";
import { cycleChart } from "./cycle-chart";
import type { Database } from "./types";

describe("cycleChart", () => {
  it("sums main volume per week", () => {
    const db = {
      cycles: [{ id: "c", studentId: "s", name: "x", startWeek: "2026-01-05", weeks: 2 }],
      days: [{ id: "d1", studentId: "s", date: "2026-01-06" }, { id: "d2", studentId: "s", date: "2026-01-13" }],
      prescriptions: [
        { dayId: "d1", isMain: true, sets: 3, reps: 5, plannedKg: 100, loadMinKg: 0, loadMaxKg: 0, targetRpe: 8 },
        { dayId: "d1", isMain: false, sets: 3, reps: 10, plannedKg: 20, loadMinKg: 0, loadMaxKg: 0, targetRpe: 8 },
        { dayId: "d2", isMain: true, sets: 2, reps: 3, plannedKg: 0, loadMinKg: 100, loadMaxKg: 110, targetRpe: 9 },
      ],
    } as unknown as Database;
    expect(cycleChart(db, "c")).toEqual([
      { week: "2026-01-05", label: "W1", volumeKg: 1500, avgRpe: 8, mainSets: 3 },
      { week: "2026-01-12", label: "W2", volumeKg: 630, avgRpe: 9, mainSets: 2 },
    ]);
  });
});
