import { describe, expect, it } from "vitest";
import { cycleWeekOf } from "./cycles";
import { currentDay, programLabel } from "./program";
import { loadDemoData } from "./demo-data";
import { weightTrend } from "./weight-trend";
import { buildCycleSheet } from "./cycle-sheet";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [{ id: "s", coachId: "c", name: "x", active: true, coachNote: "" }, { id: "other", coachId: "c", name: "o", active: true, coachNote: "" }], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
const TODAY = "2026-12-02"; // 週三

describe("loadDemoData", () => {
  it("建立 12 週週期，今天落在第 6 週", () => {
    const db = empty(); loadDemoData(db, "s", TODAY);
    expect(db.cycles).toHaveLength(1);
    expect(cycleWeekOf(db.cycles, "s", TODAY)?.weekNo).toBe(6);
    expect(db.days.filter((d) => d.studentId === "s")).toHaveLength(36); // 12 週 × 3 天
  });
  it("記錄到本週第 2 天為止，之後的天沒有記錄；實際做的日期都不晚於今天", () => {
    const db = empty(); const r = loadDemoData(db, "s", TODAY);
    const at = (s: { prescriptionId: string }) => programLabel(db, "s", db.days.find((d) => d.id === db.prescriptions.find((p) => p.id === s.prescriptionId)!.dayId)!.date);
    const labels = new Set(db.sets.map(at));
    expect(labels.has("W6 D2")).toBe(true);
    expect(labels.has("W6 D3")).toBe(false);
    expect(labels.has("W7 D1")).toBe(false);
    expect(db.sets.every((s) => s.at.slice(0, 10) <= TODAY)).toBe(true);
    expect(r.loggedDays).toBeGreaterThan(10);
  });
  it("輔助項沒有重量區間，並用 RIR／MRS／RPE 記錄", () => {
    const db = empty(); loadDemoData(db, "s", TODAY);
    const acc = db.prescriptions.filter((p) => !p.isMain);
    expect(acc.every((p) => p.loadMaxKg === 0)).toBe(true);
    expect(new Set(acc.map((p) => p.effort))).toEqual(new Set(["rpe", "rir", "mrs"]));
    expect(db.sets.some((s) => s.rir != null)).toBe(true);
    expect(db.sets.some((s) => s.mrs === true)).toBe(true);
  });
  it("主項重量逐週往上，減載週（W4、W8）比前一週低", () => {
    const db = empty(); loadDemoData(db, "s", TODAY);
    const sheet = buildCycleSheet(db, "s", TODAY);
    const top = sheet.weeks.map((w) => w.summary.lifts.squat.topKg as number);
    expect(top[2]).toBeGreaterThan(top[0]);
    expect(top[3]).toBeLessThan(top[2]);
    expect(top[4]).toBeGreaterThan(top[3]);
    expect(top[7]).toBeLessThan(top[6]);
  });
  it("產生每週重量走勢與狀態數據（含步數）", () => {
    const db = empty(); const r = loadDemoData(db, "s", TODAY);
    const squat = weightTrend(db, "s").find((e) => e.name === "背蹲")!;
    expect(squat.weeks.length).toBeGreaterThanOrEqual(5);
    expect(r.readinessRows).toBeGreaterThan(25);
    expect(db.readiness.every((x) => x.steps !== null && x.hrv !== null)).toBe(true);
  });
  it("今天的狀態還沒填，學員登入後才會先看到「今天的狀態」頁", () => {
    const db = empty(); loadDemoData(db, "s", TODAY);
    expect(db.readiness.some((r) => r.date === TODAY)).toBe(false);
    expect(db.readiness.some((r) => r.date === "2026-12-01")).toBe(true);
  });
  it("學員「目前」停在今天這週第一個還沒做的那天（W6 D3），缺課的天標成沒練", () => {
    const db = empty(); loadDemoData(db, "s", TODAY);
    const cur = currentDay(db, "s")!;
    expect(programLabel(db, "s", cur.date)).toBe("W6 D3");
    expect(db.days.filter((d) => d.skipped).every((d) => d.date < cur.date)).toBe(true);
    expect(db.days.filter((d) => d.studentId === "s" && d.date.slice(0, 10) >= "2026-10-01").map((d) => programLabel(db, "s", d.date)).slice(0, 3)).toEqual(["W1 D1", "W1 D2", "W1 D3"]);
  });
  it("只動這位學員，不碰別人；再按一次會重來而不是疊加", () => {
    const db = empty(); loadDemoData(db, "other", TODAY);
    const before = db.days.filter((d) => d.studentId === "other").length;
    loadDemoData(db, "s", TODAY); loadDemoData(db, "s", TODAY);
    expect(db.days.filter((d) => d.studentId === "other")).toHaveLength(before);
    expect(db.days.filter((d) => d.studentId === "s")).toHaveLength(36);
    expect(db.cycles.filter((c) => c.studentId === "s")).toHaveLength(1);
  });
});
