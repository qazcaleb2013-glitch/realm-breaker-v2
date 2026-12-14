import { describe, expect, it } from "vitest";
import { findMissing, restoreMissing } from "./recover";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
const mk = (): { cur: Database; old: Database } => {
  const old = empty();
  old.cycles = [{ id: "c1", studentId: "s", name: "新週期", startWeek: "2026-12-14", weeks: 4 } as never];
  old.days = [
    { id: "d1", studentId: "s", date: "2026-12-14", title: "", weekNo: 1, isD2: false } as never,
    { id: "d2", studentId: "s", date: "2026-12-15", title: "", weekNo: 1, isD2: false } as never,
    { id: "x1", studentId: "other", date: "2026-12-14", title: "", weekNo: 1, isD2: false } as never,
  ];
  old.prescriptions = [
    { id: "p1", dayId: "d1", studentId: "s", order: 0, exercise: "深蹲" } as never,
    { id: "p2", dayId: "d2", studentId: "s", order: 0, exercise: "臥推" } as never,
  ];
  old.sets = [{ id: "t1", prescriptionId: "p1", studentId: "s", setNo: 1 } as never];
  const cur = structuredClone(old);
  cur.days = cur.days.filter((d) => d.id === "d1" || d.id === "x1"); // d2 被蓋掉
  cur.prescriptions = cur.prescriptions.filter((p) => p.dayId === "d1");
  cur.cycles = [];
  return { cur, old };
};

describe("從歷史版本找回課表", () => {
  it("只列出這位學員現在沒有的天與週期", () => {
    const { cur, old } = mk();
    const r = findMissing(cur, old, "s");
    expect(r.days.map((d) => d.id)).toEqual(["d2"]);
    expect(r.days[0].items).toBe(1);
    expect(r.cycles.map((c) => c.id)).toEqual(["c1"]);
  });
  it("補回選到的天（含動作與組數），不動現有資料，也不會重複補", () => {
    const { cur, old } = mk();
    const r = restoreMissing(cur, old, "s", ["d2"], ["c1"]);
    expect(r).toEqual({ days: 1, items: 1, sets: 0, cycles: 1 });
    expect(cur.days.map((d) => d.id).sort()).toEqual(["d1", "d2", "x1"]);
    expect(cur.prescriptions.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
    expect(restoreMissing(cur, old, "s", ["d2"], ["c1"])).toEqual({ days: 0, items: 0, sets: 0, cycles: 0 });
  });
  it("別的學員的天不會被補", () => {
    const { cur, old } = mk();
    old.days.push({ id: "z", studentId: "other", date: "2026-12-16", title: "", weekNo: 1, isD2: false } as never);
    expect(restoreMissing(cur, old, "s", ["z"], [])).toEqual({ days: 0, items: 0, sets: 0, cycles: 0 });
  });
});
