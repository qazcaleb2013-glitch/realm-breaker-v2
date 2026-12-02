import { describe, expect, it } from "vitest";
import { COACH_NAV, STUDENT_NAV, isCoachNavActive, isStudentNavActive } from "@/lib/nav";

describe("bottom navigation", () => {
  it("uses the v2 student tabs and keeps calendar off the bar", () => {
    expect(STUDENT_NAV.map((item) => item.label)).toEqual(["課表", "進度", "學習", "我的"]);
    expect(STUDENT_NAV.map((item) => item.href)).toEqual([
      "/student",
      "/student/progress",
      "/student/news",
      "/student/settings",
    ]);
    expect(STUDENT_NAV.some((item) => item.href.includes("calendar") || item.label.includes("月曆"))).toBe(false);
  });

  it("keeps the coach tabs", () => {
    expect(COACH_NAV.map((item) => item.label)).toEqual(["學生", "課表", "影片", "設定"]);
    expect(COACH_NAV.map((item) => item.href)).toEqual(["/coach", "/coach/plan", "/coach/videos", "/coach/settings"]);
  });

  it("does not mark the schedule tab active on calendar or learning", () => {
    expect(isStudentNavActive("/student", "/student")).toBe(true);
    expect(isStudentNavActive("/student/calendar", "/student")).toBe(false);
    expect(isStudentNavActive("/student/news", "/student/news")).toBe(true);
    expect(isStudentNavActive("/student/calendar", "/student/news")).toBe(false);
    expect(isCoachNavActive("/coach", "/coach")).toBe(true);
    expect(isCoachNavActive("/coach/videos", "/coach")).toBe(false);
    expect(isCoachNavActive("/coach/calendar", "/coach")).toBe(false);
  });
});
