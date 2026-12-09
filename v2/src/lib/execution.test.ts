import { describe, expect, it } from "vitest";
import { studentExecution } from "./execution";
import type { Database } from "./types";

describe("studentExecution", () => {
  const db = {
    days: [
      { id: "d1", studentId: "s", date: "2026-12-01", title: "D1", weekNo: 1, isD2: false, completedAt: "2026-12-01T10:00:00Z", feeling: 4, sessionRpe: 7, sessionMinutes: 60 },
      { id: "d2", studentId: "s", date: "2026-12-03", title: "D2", weekNo: 1, isD2: false },
    ],
    prescriptions: [
      { id: "p1", dayId: "d1", studentId: "s", order: 1, exercise: "低槓深蹲", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, note: "" },
      { id: "p2", dayId: "d2", studentId: "s", order: 1, exercise: "臥推", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 80, loadMaxKg: 80, note: "" },
    ],
    sets: [
      { id: "a", prescriptionId: "p1", studentId: "s", setNo: 1, isWorking: true, loadKg: 105, reps: 5, rpe: 8, note: "", at: "2026-12-01T09:00:00Z" },
      { id: "b", prescriptionId: "p1", studentId: "s", setNo: 2, isWorking: true, loadKg: 105, reps: 5, rpe: 9, note: "", at: "2026-12-01T09:10:00Z" },
    ],
    videos: [], adjustments: [],
  } as unknown as Database;
  it("lists newest day first with planned vs done", () => {
    const r = studentExecution(db, "s");
    expect(r.map((d) => d.id)).toEqual(["d2", "d1"]);
    expect(r[1].status).toBe("done");
    expect(r[1].setsDone).toBe(2);
    expect(r[1].setsPlanned).toBe(3);
    expect(r[1].items[0].sets.map((s) => s.rpe)).toEqual([8, 9]);
    expect(r[0].status).toBe("todo");
  });
});
