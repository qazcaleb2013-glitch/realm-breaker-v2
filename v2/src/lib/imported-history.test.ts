import { describe, expect, it } from "vitest";
import { applyHistory, type HistoryFile } from "./history-import";
import { historyCycleDays, historyIndex, setsLabel } from "./imported-history";
import type { Database } from "./types";

const emptyDb = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
const ex = (name: string, load: number | null, rpe: number | null = 7) => ({ exercise: name, scheme: "standard", notes: ["慢下"], sets: [{ loadKg: load, reps: 5, rpe }, { loadKg: load, reps: 5, rpe }] });
const file: HistoryFile = {
  key: "t", name: "小明", source: { spreadsheet: "小明", spreadsheetId: "x", exportedAt: "2026-11-05" }, datesApproximate: true,
  tabs: [
    { tab: "A", phase: null, sessions: [
      { weekIndex: 0, weekLabel: "", dayLabel: "D1", exercises: [ex("深蹲", 100), ex("臥推", 80)] },
      { weekIndex: 0, weekLabel: "", dayLabel: "D2", exercises: [ex("硬舉", 150)] },
    ] },
    { tab: "B", phase: null, sessions: [{ weekIndex: 0, weekLabel: "W1", dayLabel: "D1", exercises: [ex("深蹲", 110, null)] }] },
  ],
  body: [],
};

const seeded = () => {
  const db = emptyDb();
  db.students.push({ id: "s1", coachId: "c1", name: "小明", active: true, coachNote: "" });
  db.days.push({ id: "d-real", studentId: "s1", date: "2026-12-09", title: "現在的課", weekNo: 1, isD2: false });
  db.cycles.push({ id: "c-real", studentId: "s1", name: "現在週期", startWeek: "2026-12-07", weeks: 4 });
  applyHistory(db, file, "c1", "s1", "2026-12-11");
  return db;
};

describe("historyIndex", () => {
  it("只列匯入的歷史週期，新的在前，含堂數與組數", () => {
    const idx = historyIndex(seeded(), "s1");
    expect(idx.map((c) => [c.name, c.sessions, c.sets])).toEqual([["歷史｜B", 1, 2], ["歷史｜A", 2, 6]]);
    expect(idx.every((c) => c.firstDate && c.lastDate && c.firstDate <= c.lastDate)).toBe(true);
  });
  it("別的學員看不到", () => {
    expect(historyIndex(seeded(), "s2")).toEqual([]);
  });
});

describe("historyCycleDays", () => {
  it("回傳週期裡每堂課、每個動作與實際各組", () => {
    const db = seeded();
    const a = historyIndex(db, "s1").find((c) => c.name === "歷史｜A")!;
    const days = historyCycleDays(db, "s1", a.id)!;
    expect(days.map((d) => d.title)).toEqual(["A・D1", "A・D2"]);
    expect(days[0].items.map((i) => i.exercise)).toEqual(["深蹲", "臥推"]);
    expect(days[0].items[0].note).toBe("慢下");
    expect(days[0].items[0].sets).toEqual([{ loadKg: 100, reps: 5, rpe: 7 }, { loadKg: 100, reps: 5, rpe: 7 }]);
  });
  it("不是歷史週期、或不是這位學員的，回傳 null", () => {
    const db = seeded();
    expect(historyCycleDays(db, "s1", "c-real")).toBeNull();
    const a = historyIndex(db, "s1")[0];
    expect(historyCycleDays(db, "s2", a.id)).toBeNull();
  });
});

describe("setsLabel", () => {
  it("相同的組合併、沒有 RPE 不寫", () => {
    expect(setsLabel([{ loadKg: 100, reps: 5, rpe: 8 }, { loadKg: 100, reps: 5, rpe: 8 }, { loadKg: 105, reps: 3, rpe: 8.5 }])).toBe("100kg×5 @8 ×2組、105kg×3 @8.5");
    expect(setsLabel([{ loadKg: 0, reps: 12, rpe: 0 }])).toBe("12下");
  });
});
