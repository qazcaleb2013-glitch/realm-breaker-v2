import { describe, expect, it } from "vitest";
import type { Database, TrainingDay } from "@/lib/domain";
import { dayOrPlaceholder } from "./empty-day";

function day(partial: Pick<TrainingDay, "id" | "date" | "studentId"> & Partial<TrainingDay>): TrainingDay {
  return {
    coachId: "c1",
    blockName: partial.id,
    phase: "base_strength",
    weekNo: 1,
    dayNo: 1,
    isD2Day: false,
    earlyStopAcceptedIds: [],
    ...partial,
  };
}

function db(days: TrainingDay[]): Database {
  return {
    users: [],
    students: [{ id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 0, progressionRule: "B", active: true }],
    coaches: [],
    days,
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

describe("dayOrPlaceholder", () => {
  it("stays empty when the student has no days", () => {
    const picked = dayOrPlaceholder(db([]), "s1", "c1", "2026-11-06");
    expect(picked.id).toBe("empty-s1");
    expect(picked.date).toBe("2026-11-06");
  });

  it("prefers today's date, then the next day still ahead this week", () => {
    const monday = day({ id: "mon", date: "2026-11-02", studentId: "s1", dayNo: 1 });
    const wednesday = day({ id: "wed", date: "2026-11-04", studentId: "s1", dayNo: 3 });
    const friday = day({ id: "fri", date: "2026-11-06", studentId: "s1", dayNo: 5 });
    expect(dayOrPlaceholder(db([monday, friday]), "s1", "c1", "2026-11-06").id).toBe("fri");
    expect(dayOrPlaceholder(db([monday, wednesday]), "s1", "c1", "2026-11-03").id).toBe("wed");
    expect(dayOrPlaceholder(db([monday, wednesday]), "s1", "c1", "2026-11-06").id).toBe("wed");
  });

  it("keeps the first stored day when nothing falls in this week", () => {
    const old = day({ id: "old", date: "2026-10-01", studentId: "s1" });
    const later = day({ id: "later", date: "2026-10-03", studentId: "s1" });
    expect(dayOrPlaceholder(db([old, later]), "s1", "c1", "2026-11-06").id).toBe("old");
  });
});