import { describe, expect, it } from "vitest";
import { coachInbox } from "@/lib/inbox";
import { daySummary } from "@/lib/day-summary";
import type { Database } from "@/lib/types";

function db(): Database {
  return {
    users: [], coaches: [{ id: "c", name: "教練" }], students: [{ id: "s", coachId: "c", name: "仲哲", active: true, coachNote: "" }],
    days: [
      { id: "d0", studentId: "s", date: "2026-11-30", title: "", weekNo: 1, isD2: false, completedAt: "2026-11-30T10:00:00Z" },
      { id: "d1", studentId: "s", date: "2026-12-07", title: "", weekNo: 2, isD2: false, completedAt: "2026-12-07T11:00:00Z", feeling: 1 },
      { id: "d2", studentId: "s", date: "2026-12-08", title: "上肢", weekNo: 2, isD2: false },
    ],
    prescriptions: [
      { id: "p0", dayId: "d0", studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: 2, reps: 5, targetRpe: 7, loadMinKg: 100, loadMaxKg: 110, plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      { id: "p1", dayId: "d1", studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: 2, reps: 5, targetRpe: 6, loadMinKg: 100, loadMaxKg: 110, plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "" },
    ],
    sets: [
      { id: "a", prescriptionId: "p0", studentId: "s", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 7, note: "", at: "2026-11-30T10:00:00Z" },
      { id: "b", prescriptionId: "p1", studentId: "s", setNo: 1, isWorking: true, loadKg: 110, reps: 5, rpe: 8, note: "", at: "2026-12-07T10:00:00Z" },
      { id: "c2", prescriptionId: "p1", studentId: "s", setNo: 2, isWorking: true, loadKg: 105, reps: 5, rpe: 7, note: "", at: "2026-12-07T10:10:00Z" },
    ],
    adjustments: [], readiness: [], threads: [{ id: "t", studentId: "s", authorRole: "student", authorName: "仲哲", text: "明天可以換天嗎", at: "2026-12-07T12:00:00Z" }],
    cycles: [], videos: [],
  };
}

describe("daySummary", () => {
  it("算總量、比上週、紀錄、本週進度", () => {
    const s = daySummary(db(), "s", "d1")!;
    expect(s.volumeKg).toBe(1075);
    expect(s.prevVolumeKg).toBe(500);
    expect(s.workingSets).toBe(2);
    expect(s.avgRpe).toBe(7.5);
    expect(s.minutes).toBe(10); // S6：組間 10 分鐘計入；超過 15 分鐘視為中斷不計
    expect(s.records).toEqual([{ exercise: "深蹲", loadKg: 110, reps: 5 }]);
    expect(s.week).toEqual({ done: 1, total: 2, next: "D2 上肢" });
  });
});

describe("coachInbox", () => {
  it("列出 RPE 偏高、問題、狀況差，處理完就不見", () => {
    const d = db();
    const keys = coachInbox(d, "c", "2026-12-07").map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(["rpe:p1", "question:t", "feeling:d1"]));
    d.inboxDone = [{ coachId: "c", key: "rpe:p1", at: "" }];
    expect(coachInbox(d, "c", "2026-12-07").map((i) => i.key)).not.toContain("rpe:p1");
  });
});

describe("coachInbox：排課提醒", () => {
  const cycle = { id: "cy", studentId: "s", name: "週期", startWeek: "2026-11-30", weeks: 6 };
  const planItems = (d: Database, taipei: string) =>
    coachInbox(d, "c", taipei.slice(0, 10), new Date(`${taipei}+08:00`).toISOString()).filter((i) => i.kind === "plan");
  const withCycle = () => { const d = db(); d.cycles = [cycle]; return d; };
  it("本週排好了，學員練掉一天也不提醒", () => {
    expect(planItems(withCycle(), "2026-12-09T12:00:00")).toEqual([]);
    expect(planItems(withCycle(), "2026-12-12T19:59:00")).toEqual([]);
  });
  it("本週還沒排就提醒本週", () => {
    const [i] = planItems(withCycle(), "2026-12-14T09:00:00");
    expect(i.key).toBe("plan:s:2026-12-14");
    expect(i.text).toContain("本週還沒排（第 3 週）");
  });
  it("週六晚上 8 點起提醒排下週", () => {
    const [i] = planItems(withCycle(), "2026-12-12T20:00:00");
    expect(i.key).toBe("plan:s:2026-12-14");
    expect(i.text).toContain("下週還沒排");
  });
  it("學員上傳影片、有重量調整都不再出現在待辦", () => {
    const d = db();
    d.videos = [{ id: "v", studentId: "s", prescriptionId: null, exercise: "深蹲", date: "2026-12-07", mime: "video/mp4", size: 1, note: "", uploadedBy: "student", createdAt: "2026-12-08T00:00:00Z", status: "ready", driveFileId: null }];
    d.adjustments = [{ id: "a", studentId: "s", dayId: "d1", prescriptionId: "p1", draft: {} as never, status: "open", createdAt: "2026-12-08T00:00:00Z", coachReply: "" }];
    const keys = coachInbox(d, "c", "2026-12-09").map((i) => i.key);
    expect(keys.some((k) => k.startsWith("video:") || k.startsWith("adjustment:"))).toBe(false);
  });
});
