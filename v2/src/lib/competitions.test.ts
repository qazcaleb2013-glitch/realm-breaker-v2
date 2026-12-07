import { describe, expect, it } from "vitest";
import { daysBetween, nextCompetition, phaseOf, weeksToCompetition } from "./competitions";

describe("比賽日期", () => {
  it("daysBetween 算日曆日差", () => {
    expect(daysBetween("2026-12-07", "2027-01-18")).toBe(42);
    expect(daysBetween("2026-12-07", "2026-12-07")).toBe(0);
    expect(daysBetween("2027-01-01", "2026-12-31")).toBe(-1);
  });
  it("nextCompetition 取今天（含）以後最近的一場", () => {
    const list = [{ date: "2027-03-07" }, { date: "2026-10-04" }, { date: "2027-01-18" }];
    expect(nextCompetition(list, "2026-12-07")).toEqual({ date: "2027-01-18" });
    expect(nextCompetition(list, "2027-01-18")).toEqual({ date: "2027-01-18" });
    expect(nextCompetition(list, "2027-04-01")).toBeNull();
  });
  it("phaseOf 依天數分階段", () => {
    expect(phaseOf(-3).phase).toBe("past");
    expect(phaseOf(0).phase).toBe("today");
    expect(phaseOf(5)).toMatchObject({ phase: "week" });
    expect(phaseOf(8)).toMatchObject({ phase: "taper", label: "比賽前 2 週" });
    expect(phaseOf(21).phase).toBe("taper");
    expect(phaseOf(22)).toMatchObject({ phase: "build", label: "比賽前 4 週" });
    expect(phaseOf(42).phase).toBe("build");
    expect(phaseOf(43)).toMatchObject({ phase: "far", label: "距離比賽 7 週" });
  });
  it("weeksToCompetition 用週一對週一", () => {
    // 2027-01-18 是週一；2026-12-07 是週一
    expect(weeksToCompetition("2026-12-07", "2027-01-18")).toBe(6);
    expect(weeksToCompetition("2026-12-10", "2027-01-20")).toBe(6);
    expect(weeksToCompetition("2027-01-18", "2027-01-23")).toBe(0);
    expect(weeksToCompetition("2027-01-25", "2027-01-18")).toBe(-1);
  });
});
