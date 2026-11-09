import { describe, expect, it } from "vitest";
import type { Database, ReadinessEntry } from "@/lib/domain";
import { liftWindowDeltas, weeklyBestE1rm, type FlatSet } from "@/lib/progress/analytics";
import { buildBodyComp } from "@/lib/body-comp";

function readiness(partial: Partial<ReadinessEntry> & Pick<ReadinessEntry, "date">): ReadinessEntry {
  return {
    id: partial.date,
    studentId: "s1",
    hrvMs: null,
    restingHrBpm: null,
    bodyweightKg: null,
    sleepHours: null,
    waistCm: null,
    gripKg: null,
    note: "",
    ...partial,
  } as unknown as ReadinessEntry;
}

function db(readinessRows: ReadinessEntry[], meets: { date: string; name: string }[] = []): Database {
  return {
    users: [],
    students: [],
    coaches: [],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: readinessRows,
    decisions: [],
    notifications: [],
    competitions: meets.map((meet) => ({
      id: meet.date,
      studentId: "s1",
      name: meet.name,
      date: meet.date,
      remindDaysBefore: [7, 1, 0],
      createdAt: `${meet.date}T00:00:00.000Z`,
    })),
  };
}

describe("體組成", () => {
  it("沿用晨間監測，步數標成前一天，並算出頭尾差", () => {
    const view = buildBodyComp(
      db([
        readiness({ date: "2026-11-01", bodyweightKg: 80, waistCm: 84, steps: 6000 }),
        readiness({ date: "2026-11-04", hrvMs: 60 }),
        readiness({ date: "2026-11-08", bodyweightKg: 78.4, waistCm: 82, steps: 9000 }),
      ]),
      "s1",
      "2026-11-08",
    );
    expect(view.points.map((point) => point.date)).toEqual(["2026-11-01", "2026-11-08"]);
    expect(view.points[0]).toMatchObject({ previousDaySteps: 6000, stepDate: "2026-10-31" });
    expect(view.latest).toMatchObject({ bodyweightKg: 78.4, stepDate: "2026-11-07" });
    expect(view.delta).toEqual({ bodyweightKg: -1.6, waistCm: -2, previousDaySteps: 3000 });
  });

  it("列出這位學員的比賽日", () => {
    const view = buildBodyComp(db([], [{ date: "2026-12-01", name: "全民運" }]), "s1", "2026-11-08");
    expect(view.meets).toEqual([{ date: "2026-12-01", name: "全民運", daysLeft: 23 }]);
    expect(view.points).toEqual([]);
    expect(view.delta.bodyweightKg).toBeNull();
  });
});

describe("訓練趨勢", () => {
  it("用視窗裡的每週 e1RM 算增減，並帶上最重正式組", () => {
    const sets: FlatSet[] = [
      { date: "2026-11-02", dayId: "a", phase: "base_strength", weekNo: 1, blockName: "B", exercise: "深蹲", lift: "squat", loadKg: 140, reps: 5, rpe: 8, isWorkingSet: true },
      { date: "2026-11-16", dayId: "b", phase: "base_strength", weekNo: 3, blockName: "B", exercise: "深蹲", lift: "squat", loadKg: 150, reps: 3, rpe: 8, isWorkingSet: true },
    ];
    const weekly = weeklyBestE1rm(sets);
    const squat = liftWindowDeltas(weekly, sets).find((row) => row.lift === "squat")!;
    expect(squat.samples).toBe(2);
    expect(squat.toKg).toBeGreaterThan(squat.fromKg!);
    expect(squat.deltaKg).toBeGreaterThan(0);
    expect(squat.heaviestLoadKg).toBe(150);
    expect(liftWindowDeltas(weekly, sets).find((row) => row.lift === "bench")!.deltaKg).toBeNull();
  });
});
