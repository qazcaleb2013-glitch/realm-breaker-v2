import { describe, expect, it } from "vitest";
import { buildCoachBoard, listReplyDays } from "@/lib/coach/dashboard";
import type { Database, ReadinessEntry, SetLog, TrainingDay } from "@/lib/domain";

const TODAY = "2026-11-06";

function db(partial: Partial<Database>): Database {
  return {
    users: [],
    students: [
      {
        id: "red",
        name: "紅燈",
        coachId: "coach",
        trainingAgeMonths: 12,
        bodyweightKgBaseline: 80,
        progressionRule: "B",
        active: true,
      },
      {
        id: "ok",
        name: "綠燈",
        coachId: "coach",
        trainingAgeMonths: 12,
        bodyweightKgBaseline: 70,
        progressionRule: "B",
        active: true,
      },
    ],
    coaches: [{ id: "coach", name: "King" }],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
    baselines: [],
    competitions: [],
    ...partial,
  };
}

function ready(studentId: string, date: string, sleepHours: number): ReadinessEntry {
  return {
    id: `${studentId}-${date}`,
    studentId,
    date,
    hrvMs: 0,
    restingHrBpm: 0,
    bodyweightKg: 0,
    sleepHours,
    waistCm: 0,
    gripKg: 0,
    note: "",
  };
}

describe("coach board", () => {
  it("sorts red before green and reads this week's completion", () => {
    const day: TrainingDay = {
      id: "day-red",
      studentId: "red",
      coachId: "coach",
      date: TODAY,
      blockName: "強度",
      phase: "base_strength",
      weekNo: 2,
      dayNo: 1,
      isD2Day: false,
      earlyStopAcceptedIds: [],
    };
    const set: SetLog = {
      id: "set-1",
      prescriptionId: "rx-1",
      studentId: "red",
      setNo: 1,
      isWorkingSet: true,
      loadKg: 100,
      reps: 5,
      rpe: 9,
      qualityOk: null,
      note: "",
      completedAt: `${TODAY}T01:00:00.000Z`,
    };
    const board = buildCoachBoard(
      db({
        days: [day],
        prescriptions: [
          {
            id: "rx-1",
            dayId: day.id,
            studentId: "red",
            exercise: "深蹲",
            cue: "",
            order: 1,
            isMainLift: true,
            defaultSets: 1,
            reps: 5,
            loadRangeMinKg: 90,
            loadRangeMaxKg: 110,
            maxExtraSets: 0,
            volumeMode: "anchored",
            scheme: "standard",
            targetRpe: 8,
            plannedLoadKg: 100,
            previousLoadKg: null,
          },
        ],
        setLogs: [set],
        readiness: [ready("red", TODAY, 5), ready("ok", TODAY, 8)],
      }),
      "coach",
      TODAY,
      "red",
    );
    expect(board.students.map((student) => student.id)).toEqual(["red", "ok"]);
    expect(board.students[0].lamp).toBe("red");
    expect(board.students[0].weekDone).toBe(1);
    expect(board.students[0].weekPlanned).toBe(1);
    expect(board.students[0].rpeBias).toBe(1);
    expect(board.detail?.progression[0]).toMatchObject({
      exercise: "深蹲",
      target: { loadKg: 100, reps: 5, rpe: 8 },
      actual: { loadKg: 100, reps: 5, rpe: 9 },
    });
    expect(board.detail?.signals.sleep).toBe("red");
    expect(board.students[0].reasons.join(" ")).toMatch(/睡 5h/);
    expect(board.students[0].reasons.join(" ")).toMatch(/RPE/);
    expect(board.detail?.progression[0].nextWeekKg).toBeNull();
    expect(board.detail?.signals.weight).toBe("skip");
  });

  it("does not judge weight from fewer than four prior days and lists every past day", () => {
    const dates = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];
    const readiness = dates.map((date, index) => ({
      ...ready("red", date, 8),
      bodyweightKg: index === 4 ? 83 : 80,
    }));
    const short = buildCoachBoard(db({ readiness: readiness.slice(1) }), "coach", TODAY, "red");
    expect(short.detail?.signals.weight).toBe("skip");
    const full = buildCoachBoard(db({ readiness }), "coach", TODAY, "red");
    expect(full.detail?.signals.weight).toBe("red");
    const days = Array.from({ length: 21 }, (_, index) => {
      const date = `2026-10-${String(index + 1).padStart(2, "0")}`;
      return {
        id: `old-${index}`,
        studentId: "red",
        coachId: "coach",
        date,
        blockName: "舊",
        phase: "base_strength" as const,
        weekNo: 1,
        dayNo: 1,
        isD2Day: false,
        earlyStopAcceptedIds: [],
      };
    });
    const data = db({ days });
    const first = listReplyDays(data, "red", { page: 0 });
    expect(first.total).toBe(21);
    expect(first.days).toHaveLength(20);
    expect(first.days[0].date).toBe("2026-10-21");
    expect(first.days.some((day) => day.date === "2026-10-01")).toBe(false);
    const older = listReplyDays(data, "red", { date: "2026-10-01" });
    expect(older.matched).toBe(true);
    expect(older.days.some((day) => day.date === "2026-10-01")).toBe(true);
    expect(listReplyDays(data, "ok").total).toBe(0);
  });
});
