import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/domain";
import { addVideoComment, canReadVideo, listCoachVideos } from "@/lib/coach/videos";

function db(): Database {
  return {
    users: [],
    students: [
      { id: "s1", name: "甲", coachId: "c1", trainingAgeMonths: 0, bodyweightKgBaseline: 80, progressionRule: "B", active: true },
      { id: "s2", name: "乙", coachId: "c2", trainingAgeMonths: 0, bodyweightKgBaseline: 80, progressionRule: "B", active: true },
    ],
    coaches: [{ id: "c1", name: "King" }, { id: "c2", name: "Other" }],
    days: [{ id: "d1", studentId: "s1", coachId: "c1", date: "2026-11-06", blockName: "b", phase: "base_strength", weekNo: 1, dayNo: 1, isD2Day: false, earlyStopAcceptedIds: [] }],
    prescriptions: [{
      id: "p1", dayId: "d1", studentId: "s1", exercise: "深蹲", cue: "", order: 1, isMainLift: true,
      defaultSets: 1, reps: 3, loadRangeMinKg: 100, loadRangeMaxKg: 120, maxExtraSets: 0, volumeMode: "anchored",
      scheme: "standard", targetRpe: 8, plannedLoadKg: 110, previousLoadKg: null,
    }],
    setLogs: [{
      id: "set-1", prescriptionId: "p1", studentId: "s1", setNo: 1, isWorkingSet: true, loadKg: 140, reps: 3, rpe: 8,
      qualityOk: null, note: "", completedAt: "2026-11-06T01:00:00.000Z",
      topCheck: { speed: "slow", rir: "0", consistent: false, message: "和記錄的 RPE 不一致" },
      video: { pathname: "videos/set-1", url: "/api/student/videos/set-1", contentType: "video/mp4", bytes: 20, uploadedAt: "2026-11-06T01:00:00.000Z", stored: "local", reviewedAt: null },
    }, {
      id: "set-2", prescriptionId: "p1", studentId: "s2", setNo: 1, isWorkingSet: true, loadKg: 100, reps: 3, rpe: 8,
      qualityOk: null, note: "", completedAt: "2026-11-06T01:00:00.000Z",
      video: { pathname: "videos/set-2", url: "/api/student/videos/set-2", contentType: "video/mp4", bytes: 20, uploadedAt: "2026-11-06T01:00:00.000Z", stored: "local", reviewedAt: null },
    }],
    readiness: [],
    decisions: [],
    notifications: [],
  };
}

describe("coach videos", () => {
  it("lists only this coach's uploaded sets and keeps the mismatch", () => {
    const cards = listCoachVideos(db(), "c1");
    expect(cards.map((card) => card.setId)).toEqual(["set-1"]);
    expect(cards[0]).toMatchObject({ exercise: "深蹲", loadKg: 140, reps: 3, rpe: 8, reviewed: false, mismatch: "和記錄的 RPE 不一致" });
  });

  it("treats a coach comment as the reply and ignores a bare review marker", () => {
    const data = db();
    const set = data.setLogs[0];
    set.video!.reviewedAt = "2026-11-06T02:00:00.000Z";
    expect(listCoachVideos(data, "c1")[0].reviewed).toBe(false);
    addVideoComment(data, "set-1", {
      id: "c",
      authorId: "coach-user",
      authorName: "King",
      role: "coach",
      text: "腳跟再壓實一點",
      createdAt: "2026-11-06T03:00:00.000Z",
    });
    const card = listCoachVideos(data, "c1")[0];
    expect(card.reviewed).toBe(true);
    expect(card.comments[0]).toMatchObject({ authorName: "King", role: "coach", text: "腳跟再壓實一點" });
    expect(canReadVideo(data, { role: "student", studentId: "s2", coachId: null }, "set-1")).toBe(false);
  });

  it("stops a student from reading another student's video", () => {
    const data = db();
    expect(canReadVideo(data, { role: "student", studentId: "s1", coachId: null }, "set-1")).toBe(true);
    expect(canReadVideo(data, { role: "student", studentId: "s2", coachId: null }, "set-1")).toBe(false);
    expect(canReadVideo(data, { role: "coach", studentId: null, coachId: "c2" }, "set-1")).toBe(false);
    expect(canReadVideo(data, { role: "coach", studentId: null, coachId: "c1" }, "set-1")).toBe(true);
  });
});
