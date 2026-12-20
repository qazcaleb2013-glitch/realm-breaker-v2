import { describe, expect, it } from "vitest";
import { cycleSummaries, moveWeeks, removeEmptyCycles, shiftCycle } from "./move-week";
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

  it("整個週期往後挪一週：天跟紀錄一起走，週次不變", () => {
    const db = mk();
    db.cycles = [
      { id: "hist", studentId: "s", name: "歷史", startWeek: "2026-11-02", weeks: 4 },
      { id: "now", studentId: "s", name: "過渡", startWeek: "2026-11-30", weeks: 12 },
    ] as never;
    db.days = [
      { id: "h", studentId: "s", date: "2026-11-27", title: "歷史", weekNo: 4, isD2: false },
      { id: "w1", studentId: "s", date: "2026-11-30", title: "W1", weekNo: 1, isD2: false, completedAt: "2026-12-10T00:00:00Z" },
      { id: "w2", studentId: "s", date: "2026-12-11", title: "W2", weekNo: 2, isD2: false },
      { id: "w3", studentId: "s", date: "2026-12-14", title: "W3", weekNo: 3, isD2: false },
      { id: "x", studentId: "other", date: "2026-12-21", title: "別人", weekNo: 1, isD2: false },
    ] as never;
    db.sets = [{ id: "t", prescriptionId: "pOld", studentId: "s" }] as never;
    expect(shiftCycle(db, "s", "now", 1)).toEqual({ moved: 3, from: "2026-11-30", to: "2026-12-07" });
    expect(db.days.map((d) => [d.id, d.date, d.weekNo])).toEqual([
      ["h", "2026-11-27", 4], ["w1", "2026-12-07", 1], ["w2", "2026-12-18", 2], ["w3", "2026-12-21", 3], ["x", "2026-12-21", 1],
    ]);
    expect(db.days.find((d) => d.id === "w1")?.completedAt).toBe("2026-12-10T00:00:00Z");
    expect(db.cycles.find((c) => c.id === "now")?.startWeek).toBe("2026-12-07");
    expect(db.cycles.find((c) => c.id === "hist")?.startWeek).toBe("2026-11-02");
    expect(db.sets).toHaveLength(1);
  });
  it("挪過去會撞到別的課或別的週期就拒絕，不動資料", () => {
    const db = mk();
    const before = structuredClone(db);
    // 「本週期」往後 12 週會撞到「排太遠」的課
    expect(shiftCycle(db, "s", "now", 12)).toHaveProperty("error");
    // 往後 20 週會跟沒有課的「空的」週期重疊
    expect(shiftCycle(db, "s", "now", 20)).toHaveProperty("error");
    expect(shiftCycle(db, "s", "now", 0)).toHaveProperty("error");
    expect(shiftCycle(db, "s", "nope", 1)).toHaveProperty("error");
    expect(db).toEqual(before);
  });
});
