import { describe, expect, it } from "vitest";
import type { Database, ReadinessEntry, TrainingDay } from "@/lib/domain";
import { parseWeekSchedule, selectScheduleWeek } from "@/lib/imports/week-tab-parser";
import { applyWeekSchedule, sheetDayId } from "./week-schedule";

const HEADER = ["日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)", "備註"];

function baseDb(): Database {
  const otherDay: TrainingDay = {
    id: "day-other",
    studentId: "other",
    coachId: "c1",
    date: "2026-11-06",
    blockName: "別人的課",
    phase: "base_strength",
    weekNo: 1,
    dayNo: 1,
    isD2Day: false,
    earlyStopAcceptedIds: [],
  };
  const readiness: ReadinessEntry = {
    id: "rdy-1",
    studentId: "s1",
    date: "2026-11-06",
    hrvMs: 60,
    restingHrBpm: 55,
    bodyweightKg: 80,
    sleepHours: 7,
    waistCm: 80,
    gripKg: 50,
    note: "留著",
  };
  return {
    users: [],
    students: [
      { id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 80, progressionRule: "B", active: true },
      { id: "other", name: "Lo", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 70, progressionRule: "B", active: true },
    ],
    coaches: [{ id: "c1", name: "King" }],
    days: [
      otherDay,
      {
        id: sheetDayId("s1", 5, 1),
        studentId: "s1",
        coachId: "c1",
        date: "2026-10-05",
        blockName: "舊的第五週",
        phase: "base_strength",
        weekNo: 5,
        dayNo: 1,
        isD2Day: false,
        earlyStopAcceptedIds: [],
        sheetKey: "w5d1",
      },
    ],
    prescriptions: [
      {
        id: "rx-old-w5",
        dayId: sheetDayId("s1", 5, 1),
        studentId: "s1",
        exercise: "舊深蹲",
        cue: "",
        order: 1,
        isMainLift: true,
        defaultSets: 3,
        reps: 5,
        loadRangeMinKg: 100,
        loadRangeMaxKg: 100,
        maxExtraSets: 0,
        volumeMode: "anchored",
        scheme: "standard",
        targetRpe: 8,
        plannedLoadKg: 100,
        previousLoadKg: null,
      },
    ],
    setLogs: [
      {
        id: "app-unrelated",
        prescriptionId: "rx-old-w5",
        studentId: "s1",
        setNo: 1,
        isWorkingSet: true,
        loadKg: 100,
        reps: 5,
        rpe: 8,
        qualityOk: null,
        note: "",
        completedAt: "2026-10-05T02:00:00.000Z",
      },
    ],
    readiness: [readiness],
    decisions: [],
    notifications: [],
  };
}

const ROWS = [
  ["WEEK 6"],
  ["DAY 1　深蹲"],
  HEADER,
  ["", "低槓深蹲", "4", "5", "7", "180-190", ""],
  ["DAY 5　臥推"],
  HEADER,
  ["", "賽推", "3", "5", "8", "100-110", "102.5 @8"],
];

describe("applyWeekSchedule", () => {
  it("dates DAY N onto the Taipei week and uses stable ids", () => {
    const db = baseDb();
    const selected = selectScheduleWeek(parseWeekSchedule(ROWS));
    const result = applyWeekSchedule(db, "s1", selected.sessions, { weekStart: "2026-11-02", today: "2026-11-06" });
    expect(result.imported).toBe(2);
    expect(result.todayKey).toBe("w6d5");
    expect(result.weekStart).toBe("2026-11-02");
    const days = db.days.filter((day) => day.studentId === "s1" && day.date >= "2026-11-02");
    expect(days.map((day) => [day.id, day.date, day.dayNo])).toEqual([
      [sheetDayId("s1", 6, 1), "2026-11-02", 1],
      [sheetDayId("s1", 6, 5), "2026-11-06", 5],
    ]);
    const friday = db.prescriptions.filter((item) => item.dayId === sheetDayId("s1", 6, 5));
    expect(friday.map((item) => item.exercise)).toEqual(["賽推"]);
    expect(friday[0]).toMatchObject({ id: "rx-sheet-s1-w6d5-1", loadRangeMinKg: 100, loadRangeMaxKg: 110, targetRpe: 8 });
  });

  it("is idempotent and does not wipe other students, readiness, or unrelated set logs", () => {
    const db = baseDb();
    const selected = selectScheduleWeek(parseWeekSchedule(ROWS));
    applyWeekSchedule(db, "s1", selected.sessions, { weekStart: "2026-11-02", today: "2026-11-06" });
    const rxId = "rx-sheet-s1-w6d1-1";
    db.setLogs.push({
      id: "app-logged",
      prescriptionId: rxId,
      studentId: "s1",
      setNo: 1,
      isWorkingSet: true,
      loadKg: 185,
      reps: 5,
      rpe: 7,
      qualityOk: null,
      note: "網站上記的",
      completedAt: "2026-11-02T02:00:00.000Z",
    });
    applyWeekSchedule(db, "s1", selected.sessions, { weekStart: "2026-11-02", today: "2026-11-06" });

    expect(db.days.filter((day) => day.studentId === "s1" && day.sheetKey?.startsWith("w6"))).toHaveLength(2);
    expect(db.days.find((day) => day.id === "day-other")?.blockName).toBe("別人的課");
    expect(db.days.find((day) => day.id === sheetDayId("s1", 5, 1))?.date).toBe("2026-10-05");
    expect(db.prescriptions.find((item) => item.id === "rx-old-w5")?.exercise).toBe("舊深蹲");
    expect(db.setLogs.find((set) => set.id === "app-unrelated")?.loadKg).toBe(100);
    expect(db.setLogs.find((set) => set.id === "app-logged")?.note).toBe("網站上記的");
    // 「102.5 @8」配組數 3，匯入 3 筆試算表組；再跑一次不會變成 6 筆。
    expect(db.setLogs.filter((set) => set.id.startsWith("set-sheet-") && set.prescriptionId === "rx-sheet-s1-w6d5-1")).toHaveLength(3);
    expect(db.readiness).toHaveLength(1);
    expect(db.readiness[0].note).toBe("留著");
    expect(db.students).toHaveLength(2);
  });

  it("imports an empty tab as zero days without deleting last month's sheet days", () => {
    const db = baseDb();
    const result = applyWeekSchedule(db, "s1", [], {
      weekStart: "2026-11-02",
      today: "2026-11-06",
      notes: ["有表頭，但沒有可排的動作。"],
    });
    expect(result.imported).toBe(0);
    expect(result.todayKey).toBeNull();
    expect(db.days.find((day) => day.id === sheetDayId("s1", 5, 1))).toBeTruthy();
    expect(db.readiness).toHaveLength(1);
    expect(db.days.find((day) => day.id === "day-other")).toBeTruthy();
  });
});
