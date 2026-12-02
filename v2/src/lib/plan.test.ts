import { describe, expect, it } from "vitest";
import { applyPlan, parsePlan, type PlanItemInput } from "./plan";
import type { Database } from "./types";

const WEEK = "2026-11-02"; // 週一
const item = (over: Partial<PlanItemInput> = {}): PlanItemInput => ({
  exercise: "背蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110,
  plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "", ...over,
});
const emptyDb = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

describe("parsePlan", () => {
  it("合法輸入通過", () => {
    const r = parsePlan([{ date: "2026-11-03", title: "A", isD2: false, items: [item()] }], WEEK);
    expect(r.errors).toEqual([]);
    expect(r.days[0].items[0].plannedKg).toBe(105);
  });
  it("逐條列出錯誤", () => {
    const r = parsePlan([
      { date: "2026-11-03", items: [item({ sets: 0 }), item({ loadMinKg: 120 })] },
      { date: "2026-11-03", items: [item()] },
      { date: "2026-12-25", items: [item()] },
    ], WEEK);
    expect(r.errors).toHaveLength(4);
  });
  it("建議重量要在區間內", () => {
    const r = parsePlan([{ date: WEEK, items: [item({ plannedKg: 200 })] }], WEEK);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain("請一併調整區間");
  });
});

describe("applyPlan", () => {
  it("新增整週、再次覆寫保留 id", () => {
    const db = emptyDb();
    const input = parsePlan([{ date: WEEK, title: "A", items: [item()] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, input, 1)).toEqual([]);
    const dayId = db.days[0].id, rxId = db.prescriptions[0].id;
    applyPlan(db, "s1", WEEK, input, 1);
    expect(db.days).toHaveLength(1);
    expect(db.days[0].id).toBe(dayId);
    expect(db.prescriptions[0].id).toBe(rxId);
  });
  it("已有紀錄的動作不能換、不能刪，且整批不寫", () => {
    const db = emptyDb();
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    db.sets.push({ id: "x", prescriptionId: db.prescriptions[0].id, studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" });
    const swap = parsePlan([{ date: WEEK, items: [item({ exercise: "硬舉" })] }], WEEK).days;
    expect(applyPlan(db, "s1", WEEK, swap, 1)).toHaveLength(1);
    expect(applyPlan(db, "s1", WEEK, [], 1)).toHaveLength(1);
    expect(db.prescriptions[0].exercise).toBe("背蹲");
  });
  it("不動別的學員與別的週", () => {
    const db = emptyDb();
    applyPlan(db, "s2", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    applyPlan(db, "s1", WEEK, parsePlan([{ date: WEEK, items: [item()] }], WEEK).days, 1);
    applyPlan(db, "s1", WEEK, [], 1);
    expect(db.days.map((d) => d.studentId)).toEqual(["s2"]);
  });
});
