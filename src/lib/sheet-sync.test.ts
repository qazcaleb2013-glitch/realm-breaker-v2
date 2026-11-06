import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, Student } from "@/lib/domain";
import { WEEK_TAB } from "@/lib/week-tab";

const h = vi.hoisted(() => {
  const readSheetValues = vi.fn();
  const students: Student[] = [];
  const db = {
    users: [],
    students,
    coaches: [],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
  } as Database;
  return { readSheetValues, db, configured: true };
});

vi.mock("@/lib/google-sheets", async () => {
  const actual = await vi.importActual<typeof import("@/lib/google-sheets")>("@/lib/google-sheets");
  return {
    ...actual,
    readSheetValues: (...args: unknown[]) => h.readSheetValues(...args),
    sheetsConfigured: () => h.configured,
    writeSheetCells: vi.fn(),
  };
});

vi.mock("@/lib/store", () => ({
  viewDb: (fn: (db: Database) => unknown) => Promise.resolve(fn(h.db)),
  updateDb: (fn: (db: Database) => unknown) => Promise.resolve(fn(h.db)),
}));

import { syncStudentFromSheet } from "./sheet-sync";

const HEADER = ["日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)", "備註"];

function studentWith(tab: string): Student {
  return {
    id: "s1",
    name: "小呂",
    coachId: "c1",
    trainingAgeMonths: 0,
    bodyweightKgBaseline: 0,
    progressionRule: "B",
    active: true,
    spreadsheetId: "1abcdefghijklmnopqrstuv",
    sheet: {
      spreadsheetId: "1abcdefghijklmnopqrstuv",
      tab,
      lastSyncedAt: null,
      lastError: "Unable to parse range: '境界滅殺者．改'!A1:Z1500",
    },
  };
}

describe("syncStudentFromSheet", () => {
  beforeEach(() => {
    h.readSheetValues.mockReset();
    h.configured = true;
    h.db.students.splice(0, h.db.students.length, studentWith("境界滅殺者．改"));
    h.db.days = [
      {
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
      },
    ];
    h.db.prescriptions = [];
    h.db.setLogs = [];
    h.db.readiness = [
      {
        id: "rdy",
        studentId: "s1",
        date: "2026-11-06",
        hrvMs: 1,
        restingHrBpm: 1,
        bodyweightKg: 1,
        sleepHours: 1,
        waistCm: 1,
        gripKg: 1,
        note: "留著",
      },
    ];
  });

  it("reads 本週 even when the saved tab is still an old block name", async () => {
    h.readSheetValues.mockResolvedValue([
      ["WEEK 6 · 力量"],
      ["DAY 5　深蹲"],
      HEADER,
      ["", "低槓深蹲", "1", "5", "7.5", "220–230", "", ""],
    ]);
    const result = await syncStudentFromSheet("s1", { today: "2026-11-06", weekStart: "2026-11-02" });
    expect(h.readSheetValues).toHaveBeenCalledWith("1abcdefghijklmnopqrstuv", `'${WEEK_TAB}'!A1:Z1500`);
    expect(result.todayKey).toBe("w6d5");
    expect(result.imported).toBe(1);
    expect(result.tab).toBe(WEEK_TAB);
    expect(h.db.students[0]?.sheet?.tab).toBe(WEEK_TAB);
    expect(h.db.students[0]?.sheet?.lastError).toBeNull();
    expect(h.db.days.find((day) => day.studentId === "s1")).toMatchObject({
      id: "day-sheet-s1-w6d5",
      date: "2026-11-06",
      blockName: "本週 · 第6週 第5天 深蹲",
    });
    expect(h.db.days.find((day) => day.id === "day-other")).toBeTruthy();
    expect(h.db.readiness[0]?.note).toBe("留著");
  });

  it("imports pasted CSV without calling Google", async () => {
    const csv = ["WEEK 1", "DAY 1 深蹲", HEADER.join(","), ",高槓深蹲,3,5,8,180-190,"].join("\n");
    const result = await syncStudentFromSheet("s1", { csv, today: "2026-11-03", weekStart: "2026-11-02" });
    expect(h.readSheetValues).not.toHaveBeenCalled();
    expect(result.imported).toBe(1);
    expect(result.todayKey).toBe("w1d1");
    expect(h.db.days.find((day) => day.studentId === "s1")?.date).toBe("2026-11-02");
  });

  it("treats an empty 本週 as zero days and does not throw", async () => {
    h.readSheetValues.mockResolvedValue([["備賽"], ["", "動作", "組數", "次數", "重量", "RPE"]]);
    const result = await syncStudentFromSheet("s1", { today: "2026-11-06" });
    expect(result.imported).toBe(0);
    expect(result.todayKey).toBeNull();
    expect(h.db.students[0]?.sheet?.lastError).toBeNull();
    expect(h.db.days.filter((day) => day.studentId === "s1")).toHaveLength(0);
    expect(h.db.readiness).toHaveLength(1);
  });

  it("records a Chinese hint when Google credentials are missing and no CSV was pasted", async () => {
    h.configured = false;
    await expect(syncStudentFromSheet("s1")).rejects.toThrow(/GOOGLE_SERVICE_ACCOUNT_EMAIL/);
    expect(h.readSheetValues).not.toHaveBeenCalled();
    expect(h.db.students[0]?.sheet?.lastError).toContain("本週");
    expect(h.db.students[0]?.sheet?.tab).toBe(WEEK_TAB);
  });
});
