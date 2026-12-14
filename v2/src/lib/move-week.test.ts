import { describe, expect, it } from "vitest";
import { cycleSummaries, moveWeeks, removeEmptyCycles } from "./move-week";
import type { Database } from "./types";

const mk = (): Database => {
  const db = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] } as unknown as Database;
  db.cycles = [
    { id: "now", studentId: "s", name: "本週期", startWeek: "2026-12-14", weeks: 4 },
    { id: "late", studentId: "s", name: "排太遠", startWeek: "2027-03-08", weeks: 4 },
    { id: "empty", studentId: "s", name: "空的", startWeek: "2027-05-03", weeks: 4 },
  ] as never;
  db.days = [
    { id: "old1", studentId: "s", date: "2026-12-15", title: "舊", weekNo: 1, isD2: false },
    { id: "n1", studentId: "s", date: "2027-03-08", title: "新A", weekNo: 1, isD2: false },
    { id: "n2", studentId: "s", date: "2027-03-10", title: "新B", weekNo: 1, isD2: false },
    { id: "x", studentId: "other", date: "2026-12-15", title: "別人", weekNo: 1, isD2: false },
  ] as never;
  db.prescriptions = [
    { id: "pOld", dayId: "old1", studentId: "s", order: 0, exercise: "深蹲" },
    { id: "pN1", dayId: "n1", studentId: "s", order: 0, exercise: "深蹲" },
    { id: "pX", dayId: "x", studentId: "other", order: 0, exercise: "臥推" },
  ] as never;
  return db;
};

describe("把排錯週的課表搬回來", () => {
  it("搬到目標週、換掉目標週沒練過的天，別的學員不動", () => {
    const db = mk();
    expect(moveWeeks(db, "s", "2027-03-08", "2026-12-14")).toEqual({ moved: 2, replaced: 1 });
    const mine = db.days.filter((d) => d.studentId === "s").map((d) => [d.id, d.date, d.weekNo]);
    expect(mine).toEqual([["n1", "2026-12-14", 1], ["n2", "2026-12-16", 1]]);
    expect(db.prescriptions.map((p) => p.id).sort()).toEqual(["pN1", "pX"]);
    expect(db.days.find((d) => d.id === "x")?.date).toBe("2026-12-15");
  });
  it("有練習紀錄就拒絕，不動資料", () => {
    const db = mk();
    db.sets = [{ id: "t", prescriptionId: "pOld", studentId: "s" }] as never;
    const before = structuredClone(db);
    expect(moveWeeks(db, "s", "2027-03-08", "2026-12-14")).toHaveProperty("error");
    expect(db).toEqual(before);
  });
  it("只接受週一、不重疊、來源要有課", () => {
    const db = mk();
    expect(moveWeeks(db, "s", "2027-03-09", "2026-12-14")).toHaveProperty("error");
    expect(moveWeeks(db, "s", "2027-03-08", "2027-03-15", 2)).toHaveProperty("error");
    expect(moveWeeks(db, "s", "2027-05-03", "2026-12-14")).toHaveProperty("error");
  });
  it("只刪沒有課表的週期", () => {
    const db = mk();
    moveWeeks(db, "s", "2027-03-08", "2026-12-14");
    expect(removeEmptyCycles(db, "s", ["late", "empty", "now"])).toEqual({ removed: ["排太遠", "空的"], kept: ["本週期"] });
    expect(db.cycles.map((c) => c.id)).toEqual(["now"]);
  });
  it("週期摘要列出有課的週", () => {
    const s = cycleSummaries(mk(), "s");
    expect(s.map((c) => [c.id, c.days, c.weeksWithDays])).toEqual([["now", 1, ["2026-12-14"]], ["late", 2, ["2027-03-08"]], ["empty", 0, []]]);
  });
});
