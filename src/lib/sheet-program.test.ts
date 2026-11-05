import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { parseRbProgram } from "@/lib/imports/rb-program-parser";
import { applySheetProgram, formatActual, sheetWritesFor } from "./sheet-program";

const HEADER = [
  "日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)",
  "身體狀態／備註", "末組重量(kg)", "末組RPE", "末組目標RPE",
];

const ROWS = [
  ["REALM BREAKER · 境破訓練系統"],
  ["WEEK 6 · 力量推進 2／6"],
  ["DAY 4　賽推 2°"],
  HEADER,
  ["", "4-2-0 Tempo 賽推", "1", "2", "6.0", "132.5–137.5", "140 @6", "", "140", "6", "6"],
  ["", "站姿肩推", "3", "7", "6.0", "", "50 @6"],
  ["DAY 5　深蹲頂組 + 賽推 3°"],
  HEADER,
  ["", "低槓深蹲 頂組", "1", "5", "7.5", "220–230", "", "", "", "", "7.5"],
  ["", "低槓深蹲 back-off", "3", "5", "5.5", "175–185", "", "固定 3 組"],
  ["", "引體向上", "3", "10", "7.0"],
];

function emptyDb(): Database {
  return {
    users: [],
    students: [
      { id: "s1", name: "小呂", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 0, progressionRule: "B", active: true },
    ],
    coaches: [{ id: "c1", name: "King" }],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

describe("applySheetProgram", () => {
  it("makes the next unfinished session today's session and imports history", () => {
    const db = emptyDb();
    const result = applySheetProgram(db, "s1", parseRbProgram(ROWS), "境界滅殺者.改", "2026-11-06");
    expect(result).toEqual({ todayKey: "w6d5", history: 1 });
    const first = db.days.find((d) => d.studentId === "s1")!;
    expect(first).toMatchObject({ sheetKey: "w6d5", date: "2026-11-06", weekNo: 6, dayNo: 5 });
    const today = db.prescriptions.filter((p) => p.dayId === first.id);
    expect(today.map((p) => p.exercise)).toEqual(["低槓深蹲 頂組", "低槓深蹲 back-off", "引體向上"]);
    expect(today[0]).toMatchObject({ isMainLift: true, loadRangeMinKg: 220, loadRangeMaxKg: 230, plannedLoadKg: 225, targetRpe: 7.5 });
    expect(today[2]).toMatchObject({ isMainLift: false, loadRangeMinKg: 0, plannedLoadKg: 0 });
    // 歷史：W6 D4 的實際重量匯入成組紀錄
    expect(db.setLogs.filter((s) => s.prescriptionId.includes("w6d4")).map((s) => s.loadKg)).toEqual([140, 50, 50, 50]);
  });

  it("is idempotent and keeps sets logged on the website", () => {
    const db = emptyDb();
    const program = parseRbProgram(ROWS);
    applySheetProgram(db, "s1", program, "tab", "2026-11-06");
    const rxId = db.prescriptions.find((p) => p.exercise === "低槓深蹲 頂組")!.id;
    db.setLogs.push({
      id: "app-1", prescriptionId: rxId, studentId: "s1", setNo: 1, isWorkingSet: true,
      loadKg: 225, reps: 5, rpe: 7.5, qualityOk: null, note: "", completedAt: "2026-11-06T02:00:00.000Z",
    });
    // 寫回後試算表顯示 D5 已有實際重量；同一天再同步仍停在 D5
    const synced = parseRbProgram(ROWS.map((r) => (r[1] === "低槓深蹲 頂組" ? ["", r[1], "1", "5", "7.5", "220–230", "225 @7.5", "", "225", "7.5", "7.5"] : r)));
    const again = applySheetProgram(db, "s1", synced, "tab", "2026-11-06");
    expect(again.todayKey).toBe("w6d5");
    expect(db.setLogs.filter((s) => s.id === "app-1")).toHaveLength(1);
    expect(db.days.filter((d) => d.studentId === "s1")).toHaveLength(2);
  });
});

describe("write-back", () => {
  it("formats sets the way students write them", () => {
    expect(formatActual([{ loadKg: 165, rpe: 8 }, { loadKg: 165, rpe: 8.5 }, { loadKg: 165, rpe: 9 }])).toBe("165*3 @8/8.5/9");
    expect(formatActual([{ loadKg: 105, rpe: 6 }, { loadKg: 110, rpe: 6.5 }])).toBe("105/110 @6/6.5");
    expect(formatActual([{ loadKg: 225, rpe: 7.5 }])).toBe("225 @7.5");
    expect(formatActual([])).toBe("");
  });

  it("targets the actual, last-load and last-RPE cells of the prescription row", () => {
    const db = emptyDb();
    applySheetProgram(db, "s1", parseRbProgram(ROWS), "境界滅殺者.改", "2026-11-06");
    const rx = db.prescriptions.find((p) => p.exercise === "低槓深蹲 頂組")!;
    db.setLogs.push({
      id: "app-1", prescriptionId: rx.id, studentId: "s1", setNo: 1, isWorkingSet: true,
      loadKg: 225, reps: 5, rpe: 7.5, qualityOk: null, note: "", completedAt: "2026-11-06T02:00:00.000Z",
    });
    expect(sheetWritesFor(db, rx.id, "境界滅殺者.改")).toEqual([
      { range: "'境界滅殺者.改'!G9", value: "225 @7.5" },
      { range: "'境界滅殺者.改'!I9", value: 225 },
      { range: "'境界滅殺者.改'!J9", value: 7.5 },
    ]);
    expect(sheetWritesFor(db, rx.id, "境界滅殺者．改").map((w) => w.range)).toEqual([
      "'境界滅殺者.改'!G9",
      "'境界滅殺者.改'!I9",
      "'境界滅殺者.改'!J9",
    ]);
    const accessory = db.prescriptions.find((p) => p.exercise === "引體向上")!;
    expect(sheetWritesFor(db, accessory.id, "境界滅殺者.改")).toEqual([
      { range: "'境界滅殺者.改'!G11", value: "" },
    ]);
  });
});
