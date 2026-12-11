import { describe, expect, it } from "vitest";
import { latestFixFor, markFeedbackSeen, parseReview, unseenFeedback } from "./video-review";
import { trainingCalendar } from "./calendar";
import type { Database, Video } from "./types";

const vid = (id: string, over: Partial<Video> = {}): Video => ({
  id, studentId: "s1", prescriptionId: null, exercise: "深蹲", date: "2026-12-01", mime: "video/mp4", size: 1, note: "",
  uploadedBy: "student", createdAt: "2026-12-01T10:00:00Z", status: "ready", driveFileId: null, ...over,
});
const db = (videos: Video[], sets: Database["sets"] = []) => ({ videos, sets } as unknown as Database);
const fix = (at: string) => ({ verdict: "fix" as const, issues: ["膝蓋內夾"], comment: "膝蓋推出去", coachName: "教練", at, seenAt: null });

describe("parseReview", () => {
  it("要選 OK 或修正", () => expect(parseReview({})).toMatch(/請選/));
  it("修正要有問題或說明", () => expect(parseReview({ verdict: "fix" })).toMatch(/請點選/));
  it("OK 時清掉問題、去重", () => {
    expect(parseReview({ verdict: "good", issues: ["a"], comment: " 很好 " })).toEqual({ verdict: "good", issues: [], comment: "很好" });
    expect(parseReview({ verdict: "fix", issues: ["a", "a", " ", 3] })).toEqual({ verdict: "fix", issues: ["a"], comment: "" });
  });
});

describe("feedback", () => {
  it("未讀的回饋，最新在前；看過就消失", () => {
    const d = db([vid("a", { review: fix("2026-12-02T00:00:00Z") }), vid("b", { review: fix("2026-12-03T00:00:00Z") }), vid("c"), vid("x", { studentId: "s2", review: fix("2026-12-03T00:00:00Z") })]);
    expect(unseenFeedback(d, "s1").map((x) => x.videoId)).toEqual(["b", "a"]);
    expect(markFeedbackSeen(d, "s1", ["a", "x"], "2026-12-04T00:00:00Z")).toBe(1);
    expect(unseenFeedback(d, "s1").map((x) => x.videoId)).toEqual(["b"]);
  });
  it("練到同動作時提醒最近一次的修正；之後說 OK 就不提醒", () => {
    const d = db([vid("a", { review: fix("2026-12-02T00:00:00Z") })]);
    expect(latestFixFor(d, "s1", "深蹲", "2026-12-09")?.issues).toEqual(["膝蓋內夾"]);
    expect(latestFixFor(d, "s1", "臥推", "2026-12-09")).toBeNull();
    expect(latestFixFor(d, "s1", "深蹲", "2027-02-01")).toBeNull();
    d.videos.push(vid("b", { date: "2026-12-05", review: { ...fix("2026-12-06T00:00:00Z"), verdict: "good", issues: [] } }));
    expect(latestFixFor(d, "s1", "深蹲", "2026-12-09")).toBeNull();
  });
});

describe("trainingCalendar", () => {
  const set = (at: string, loadKg = 100, isWorking = true) => ({ id: at, prescriptionId: "p", studentId: "s1", setNo: 1, isWorking, loadKg, reps: 5, rpe: 8, note: "", at });
  it("12 週、依台北日期累計，連續週數", () => {
    const now = new Date("2026-12-09T04:00:00Z"); // 週三
    const c = trainingCalendar(db([], [set("2026-12-08T17:00:00Z"), set("2026-12-09T01:00:00Z", 50), set("2026-12-02T10:00:00Z"), set("2026-12-02T10:05:00Z", 100, false), set("2026-11-24T10:00:00Z")]), "s1", 12, now);
    expect(c.days).toHaveLength(84);
    expect(c.start).toBe("2026-09-21");
    const d9 = c.days.find((x) => x.date === "2026-12-09")!;
    expect(d9).toMatchObject({ sets: 2, volume: 750, level: 4 });
    expect(c.days.find((x) => x.date === "2026-12-02")).toMatchObject({ sets: 1, volume: 500, level: 3 });
    expect(c.streakWeeks).toBe(3);
    expect(c.activeDays).toBe(3);
  });
});

import { coachVideoQueue } from "./video-review";
describe("coachVideoQueue", () => {
  it("只列自己學員、學員上傳、14 天內、還沒回饋的，最舊在前，附最重那組", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const d = {
      students: [{ id: "s1", name: "小明", coachId: "c" }, { id: "s2", name: "別人", coachId: "x" }],
      videos: [
        vid("a", { createdAt: "2026-12-08T10:00:00Z", prescriptionId: "p1" }),
        vid("b", { createdAt: "2026-12-07T10:00:00Z" }),
        vid("old", { createdAt: "2026-11-01T10:00:00Z" }),
        vid("done", { createdAt: "2026-12-08T10:00:00Z", review: fix("2026-12-08T11:00:00Z") }),
        vid("coach", { createdAt: "2026-12-08T10:00:00Z", uploadedBy: "coach" }),
        vid("other", { studentId: "s2", createdAt: "2026-12-08T10:00:00Z" }),
      ],
      sets: [
        { prescriptionId: "p1", isWorking: true, loadKg: 150, reps: 3, rpe: 8 },
        { prescriptionId: "p1", isWorking: true, loadKg: 160, reps: 3, rpe: 8.5 },
        { prescriptionId: "p1", isWorking: false, loadKg: 200, reps: 1, rpe: 5 },
      ],
    } as unknown as Database;
    const q = coachVideoQueue(d, "c", now);
    expect(q.map((x) => x.id)).toEqual(["b", "a"]);
    expect(q[1]).toMatchObject({ studentName: "小明", best: "160 kg × 3 @8.5" });
  });
  it("影片有標組次就顯示那一組的重量；沒標的列出當天所有組", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const d = {
      students: [{ id: "s1", name: "小明", coachId: "c" }],
      videos: [
        vid("tagged", { createdAt: "2026-12-07T10:00:00Z", prescriptionId: "p1", setNo: 2 }),
        vid("untagged", { createdAt: "2026-12-08T10:00:00Z", prescriptionId: "p1" }),
        vid("missing", { createdAt: "2026-12-08T11:00:00Z", prescriptionId: "p1", setNo: 9 }),
      ],
      sets: [
        { prescriptionId: "p1", setNo: 1, isWorking: true, loadKg: 90, reps: 5, rpe: 6 },
        { prescriptionId: "p1", setNo: 2, isWorking: true, loadKg: 95, reps: 7, rpe: 7 },
      ],
    } as unknown as Database;
    const q = coachVideoQueue(d, "c", now);
    expect(q[0].setLine).toBe("第 2 組　95 kg × 7 @7");
    expect(q[1].setLine).toBe("");
    expect(q[1].sets).toEqual(["90 kg × 5 @6", "95 kg × 7 @7"]);
    expect(q[2].setLine).toBe("");
  });
});
