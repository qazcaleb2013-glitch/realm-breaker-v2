import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, Student } from "@/lib/domain";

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
  return { readSheetValues, db };
});

vi.mock("@/lib/google-sheets", async () => {
  const actual = await vi.importActual<typeof import("@/lib/google-sheets")>("@/lib/google-sheets");
  return {
    ...actual,
    readSheetValues: (...args: unknown[]) => h.readSheetValues(...args),
    sheetsConfigured: () => true,
    writeSheetCells: vi.fn(),
  };
});

vi.mock("@/lib/store", () => ({
  viewDb: (fn: (db: Database) => unknown) => Promise.resolve(fn(h.db)),
  updateDb: (fn: (db: Database) => unknown) => Promise.resolve(fn(h.db)),
}));

import { syncStudentFromSheet } from "./sheet-sync";

const HEADER = ["日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)", "身體狀態／備註", "末組重量(kg)", "末組RPE", "末組目標RPE"];

function studentWith(tab: string): Student {
  return {
    id: "s1",
    name: "小呂",
    coachId: "c1",
    trainingAgeMonths: 0,
    bodyweightKgBaseline: 0,
    progressionRule: "B",
    active: true,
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
    h.db.students.splice(0, h.db.students.length, studentWith("境界滅殺者．改"));
    h.db.days = [];
    h.db.prescriptions = [];
    h.db.setLogs = [];
  });

  it("reads 境界滅殺者.改 when the saved tab still uses a fullwidth period", async () => {
    h.readSheetValues.mockResolvedValue([
      ["REALM BREAKER"],
      ["WEEK 6 · 力量"],
      ["DAY 5　深蹲"],
      HEADER,
      ["", "低槓深蹲", "1", "5", "7.5", "220–230", "", "", "", "", "7.5"],
    ]);
    const result = await syncStudentFromSheet("s1");
    expect(h.readSheetValues).toHaveBeenCalledWith("1abcdefghijklmnopqrstuv", "'境界滅殺者.改'!A1:Z1500");
    expect(result.todayKey).toBe("w6d5");
    expect(h.db.students[0]?.sheet?.tab).toBe("境界滅殺者.改");
    expect(h.db.students[0]?.sheet?.lastError).toBeNull();
    expect(h.db.days[0]?.blockName.startsWith("境界滅殺者.改")).toBe(true);
  });
});
