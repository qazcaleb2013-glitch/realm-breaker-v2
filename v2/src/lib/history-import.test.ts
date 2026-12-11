import { describe, expect, it } from "vitest";
import { applyHistory, assignWeeks, buildHistory, importedTo, removeHistory, type HistoryFile } from "./history-import";
import { HISTORY_SOURCES } from "./history-sources";
import type { Database } from "./types";

const emptyDb = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
const ex = (name: string, load: number | null, rpe: number | null = 7, scheme = "standard") => ({ exercise: name, scheme, notes: [], sets: [{ loadKg: load, reps: 5, rpe }, { loadKg: load, reps: 5, rpe }] });
const file: HistoryFile = {
  key: "t", name: "小明", source: { spreadsheet: "小明", spreadsheetId: "x", exportedAt: "2026-11-05" }, datesApproximate: true,
  tabs: [
    { tab: "A", phase: null, sessions: [
      // 同一個 weekIndex 裡課表循環兩次 → 兩週
      { weekIndex: 0, weekLabel: "", dayLabel: "", exercises: [ex("深蹲", 100), ex("臥推", 80)] },
      { weekIndex: 0, weekLabel: "", dayLabel: "", exercises: [ex("硬舉", 150), ex("腿推", null, null, "3mrs")] },
      { weekIndex: 0, weekLabel: "", dayLabel: "", exercises: [ex("深蹲", 105), ex("臥推", 82.5)] },
      { weekIndex: 0, weekLabel: "", dayLabel: "", exercises: [ex("硬舉", 155)] },
    ] },
    { tab: "B", phase: null, sessions: [{ weekIndex: 0, weekLabel: "W1", dayLabel: "D1", exercises: [ex("深蹲", 110, null)] }] },
  ],
  body: [{ date: "2026-01-05", bodyweightKg: 80, waistCm: null, sleepHours: 7, restingHrBpm: null, hrvMs: null, steps: null }],
};

describe("assignWeeks", () => {
  it("課表循環時切成多週，分頁換了就是新的一週", () => {
    expect(assignWeeks(file).map((r) => r.week)).toEqual([0, 0, 1, 1, 2]);
  });
});

describe("buildHistory", () => {
  const b = buildHistory(file, "s1", "2026-11-30");
  it("最後一週排在 endWeek，往回每週 7 天", () => {
    expect(b.weeks).toBe(3);
    expect(b.days.map((d) => d.date)).toEqual(["2026-11-16", "2026-11-19", "2026-11-23", "2026-11-26", "2026-11-30"]);
    expect(b.lastDate).toBe("2026-11-30");
  });
  it("組數照原表、沒寫 RPE 存 0 並註記，MRS 輔助項用 mrs", () => {
    expect(b.sets).toHaveLength(16);
    const mrs = b.prescriptions.find((p) => p.exercise === "腿推")!;
    expect(mrs.effort).toBe("mrs");
    expect(mrs.isMain).toBe(false);
    const last = b.sets.filter((s) => s.prescriptionId === b.prescriptions.at(-1)!.id);
    expect(last.every((s) => s.rpe === 0 && s.rpeSource === "default" && s.note.includes("RPE 未記錄"))).toBe(true);
    expect(b.sets.every((s) => s.at.startsWith(b.days.find((d) => d.id === b.prescriptions.find((p) => p.id === s.prescriptionId)!.dayId)!.date))).toBe(true);
  });
  it("每個分頁一個歷史週期", () => {
    expect(b.cycles.map((c) => [c.name, c.startWeek, c.weeks])).toEqual([["歷史｜A", "2026-11-16", 2], ["歷史｜B", "2026-11-30", 1]]);
  });
});

describe("applyHistory / removeHistory", () => {
  const seedDb = () => {
    const db = emptyDb();
    db.students.push({ id: "s1", coachId: "c1", name: "小明", active: true, coachNote: "" });
    db.days.push({ id: "d-real", studentId: "s1", date: "2026-12-09", title: "現在的課", weekNo: 1, isD2: false });
    db.sets.push({ id: "set-real", prescriptionId: "rx-real", studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "2026-12-09T04:00:00Z" });
    db.readiness.push({ id: "r-real", studentId: "s1", date: "2026-01-05", sleepHours: 8, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: 81, soreness: null, stress: null, mood: null });
    return db;
  };
  it("接到既有學員：排在第一筆網站課表的前一週，不動原本資料，同一天狀態不蓋", () => {
    const db = seedDb();
    const r = applyHistory(db, file, "c1", "s1", "2026-12-11");
    if ("error" in r) throw new Error(r.error);
    expect(r.build.lastDate).toBe("2026-11-30");
    expect(db.days.find((d) => d.id === "d-real")).toBeTruthy();
    expect(db.sets.find((s) => s.id === "set-real")).toBeTruthy();
    expect(db.readiness.filter((x) => x.date === "2026-01-05")).toHaveLength(1);
    expect(importedTo(db, "t")).toBe("s1");
  });
  it("重新匯入不會重複，移除只刪匯入的", () => {
    const db = seedDb();
    applyHistory(db, file, "c1", "s1", "2026-12-11");
    applyHistory(db, file, "c1", "s1", "2026-12-11");
    expect(db.days).toHaveLength(6);
    expect(removeHistory(db, "t")).toBe(5);
    expect(db.days.map((d) => d.id)).toEqual(["d-real"]);
    expect(db.sets.map((s) => s.id)).toEqual(["set-real"]);
    expect(db.cycles).toHaveLength(0);
  });
  it("新增只有歷史的學員；移除後學員也拿掉；別的教練的學員不能接", () => {
    const db = seedDb();
    const r = applyHistory(db, file, "c1", "new", "2026-12-11");
    if ("error" in r) throw new Error(r.error);
    expect(r.created).toBe(true);
    expect(db.students.find((s) => s.id === r.studentId)?.name).toBe("小明");
    expect(db.users).toHaveLength(0);
    removeHistory(db, "t");
    expect(db.students.map((s) => s.id)).toEqual(["s1"]);
    expect(applyHistory(db, file, "c2", "s1", "2026-12-11")).toEqual({ error: "找不到這位學員" });
  });
});

describe("實際資料", () => {
  it("每一份都能轉換，組數不漏、id 不重複", () => {
    for (const f of HISTORY_SOURCES) {
      const b = buildHistory(f, "x", "2026-11-30");
      const raw = f.tabs.reduce((a, t) => a + t.sessions.reduce((c, s) => c + s.exercises.reduce((d, e) => d + e.sets.length, 0), 0), 0);
      expect(b.sets).toHaveLength(raw);
      expect(b.days.length).toBeGreaterThan(["zhongzhe", "guanlin"].includes(f.key) ? 250 : 0);
      expect(b.prescriptions.every((p) => p.targetRpe >= 0 && p.targetRpe <= 10)).toBe(true);
      expect(new Set(b.days.map((d) => d.id)).size).toBe(b.days.length);
      expect(b.cycles.every((c) => c.weeks >= 1 && c.weeks <= 26)).toBe(true);
    }
  });
});
