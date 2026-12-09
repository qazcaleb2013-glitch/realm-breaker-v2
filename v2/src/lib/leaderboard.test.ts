import { describe, expect, it } from "vitest";
import { dots, ipfGl } from "./leaderboard";

describe("dots", () => {
  it("matches known values", () => {
    expect(dots(700, 83, "M")).toBeCloseTo(472.6, 1);
    expect(dots(400, 63, "F")).toBeGreaterThan(400);
  });
  it("ipf gl", () => expect(ipfGl(700, 83, "M")).toBeCloseTo(96.9, 0));
});

import { leaderboard, validResult } from "./leaderboard";
import type { Database } from "./types";

const res = (squat: number, bench: number, deadlift: number, bw: number) => ({ bodyweightKg: bw, squat, bench, deadlift, reportedBy: "student" as const, at: "" });
const comp = (id: string, studentId: string, date: string, result?: ReturnType<typeof res>) => ({ id, studentId, name: id, date, weightClass: "", note: "", createdBy: "student" as const, updatedAt: "", result });
const db = (competitions: ReturnType<typeof comp>[]) => ({
  students: [
    { id: "a", coachId: "c", name: "甲", active: true, coachNote: "" },
    { id: "b", coachId: "c", name: "乙", active: true, coachNote: "", sex: "F" as const },
    { id: "n", coachId: "c", name: "無成績", active: true, coachNote: "" },
  ],
  competitions,
}) as unknown as Database;

describe("leaderboard：只用比賽成績", () => {
  it("沒有比賽成績的人不排名，排在最後", () => {
    const rows = leaderboard(db([comp("m1", "a", "2026-10-01", res(200, 130, 240, 83))]), "c");
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "n"]);
    expect(rows[0].score).toBeCloseTo(dots(570, 83, "M"), 1);
    expect(rows[1].score).toBeNull();
    expect(rows[0].meet).toEqual({ name: "m1", date: "2026-10-01" });
  });
  it("三項沒有都成功（有 0）就不計入", () => {
    expect(validResult({ result: res(200, 0, 240, 83) })).toBe(false);
    expect(validResult({ result: res(200, 130, 240, 0) })).toBe(false);
    expect(validResult({})).toBe(false);
    const rows = leaderboard(db([comp("m1", "a", "2026-10-01", res(200, 0, 240, 83))]), "c");
    expect(rows[0].score).toBeNull();
  });
  it("多場比賽取分數最高的一場；公式可切換", () => {
    const list = [comp("old", "a", "2026-05-01", res(180, 120, 220, 83)), comp("new", "a", "2026-10-01", res(200, 130, 240, 83))];
    const d = leaderboard(db(list), "c", "dots")[0];
    expect(d.meet?.name).toBe("new");
    expect(leaderboard(db(list), "c", "gl")[0].score).toBeCloseTo(ipfGl(570, 83, "M"), 2);
  });
  it("女生用女生係數", () => {
    const rows = leaderboard(db([comp("m", "b", "2026-10-01", res(120, 70, 150, 63))]), "c");
    expect(rows[0].score).toBeCloseTo(dots(340, 63, "F"), 1);
  });
});
