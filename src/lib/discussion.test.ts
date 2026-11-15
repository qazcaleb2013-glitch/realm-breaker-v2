import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { buildDiscussion, markDiscussionRead, postDiscussionMessage, unansweredCount } from "@/lib/discussion";

function db(): Database {
  return {
    users: [],
    students: [],
    coaches: [],
    days: [{ id: "d1", studentId: "s1", coachId: "c1", date: "2026-11-06", blockName: "x", phase: "base_strength", weekNo: 1, dayNo: 2, isD2Day: false, earlyStopAcceptedIds: [] }],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

const at = (minute: number) => new Date(Date.UTC(2026, 10, 12, 0, minute));
const ask = (d: Database, text: string, minute: number, extra = {}) =>
  postDiscussionMessage(d, { studentId: "s1", authorRole: "student", authorName: "小呂", text, ...extra }, at(minute));
const reply = (d: Database, text: string, minute: number) =>
  postDiscussionMessage(d, { studentId: "s1", authorRole: "coach", authorName: "教練", text }, at(minute));

describe("問題討論", () => {
  it("未回覆數：教練回覆後歸零，之後再問又算", () => {
    const d = db();
    ask(d, "深蹲膝蓋會痛", 1);
    ask(d, "要不要降重", 2);
    expect(unansweredCount(d, "s1")).toBe(2);
    reply(d, "先降 10%", 3);
    expect(unansweredCount(d, "s1")).toBe(0);
    ask(d, "了解", 4);
    expect(unansweredCount(d, "s1")).toBe(1);
  });

  it("已讀只標對方的訊息", () => {
    const d = db();
    ask(d, "問題", 1);
    reply(d, "回覆", 2);
    markDiscussionRead(d, "s1", "coach", at(5));
    expect(buildDiscussion(d, "s1", "coach").unread).toBe(0);
    expect(buildDiscussion(d, "s1", "student").unread).toBe(1);
  });

  it("掛在某一堂時帶出標籤，別人的課不能掛", () => {
    const d = db();
    ask(d, "這堂太重", 1, { dayId: "d1" });
    expect(buildDiscussion(d, "s1", "coach").messages[0].dayLabel).toBe("11/6 第 2 堂");
    expect(() => postDiscussionMessage(d, { studentId: "s2", authorRole: "student", authorName: "x", text: "hi", dayId: "d1" })).toThrow("找不到這一堂");
  });

  it("空白與過長內容被擋下", () => {
    const d = db();
    expect(() => ask(d, "   ", 1)).toThrow("請輸入內容");
    expect(() => ask(d, "字".repeat(1001), 1)).toThrow("1000");
  });
});
