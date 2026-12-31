import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/types";

const hoisted = vi.hoisted(() => ({
  db: null as unknown as Database,
  role: "coach" as "coach" | "student",
  profileId: "c1",
  pushCalls: 0,
}));

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async (expected: "coach" | "student") => {
    if (hoisted.role !== expected) return { error: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) };
    return { user: { id: `u-${hoisted.profileId}`, role: hoisted.role, profileId: hoisted.profileId } };
  }),
}));

vi.mock("@/lib/db", () => ({
  readDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
  mutateDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
  newId: (prefix: string) => `${prefix}-mock`,
}));

vi.mock("@/lib/push-server", () => ({
  pushToUser: vi.fn(async () => {
    hoisted.pushCalls += 1;
    return 1;
  }),
}));

import { POST as postDayStatus } from "@/app/api/student/day-status/route";
import { GET as getReport, POST as postReport } from "./route";

function makeDb(): Database {
  return {
    users: [
      { id: "u-c1", email: "c@example.com", passwordHash: "x", name: "教練", role: "coach", profileId: "c1" },
      { id: "u-s1", email: "s@example.com", passwordHash: "x", name: "學員甲", role: "student", profileId: "s1" },
    ],
    coaches: [{ id: "c1", name: "教練" }],
    students: [
      { id: "s1", coachId: "c1", name: "學員甲", active: true, coachNote: "" },
      { id: "s-other", coachId: "c2", name: "別隊學員", active: true, coachNote: "" },
    ],
    days: [
      { id: "d1", studentId: "s1", date: "2026-12-21", title: "D1", weekNo: 1, isD2: false, completedAt: "2026-12-21T10:00:00Z" },
      { id: "d2", studentId: "s1", date: "2026-12-24", title: "D2", weekNo: 1, isD2: false },
    ],
    prescriptions: [
      { id: "p1", dayId: "d1", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true, sets: 2, reps: 5, targetRpe: 8, loadMinKg: 120, loadMaxKg: 120, plannedKg: 120, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      { id: "p2", dayId: "d2", studentId: "s1", order: 0, exercise: "賽推", isMain: true, sets: 2, reps: 5, targetRpe: 8, loadMinKg: 90, loadMaxKg: 90, plannedKg: 90, volumeMode: "anchored", maxExtraSets: 0, note: "" },
    ],
    sets: [
      { id: "set1", prescriptionId: "p1", studentId: "s1", setNo: 1, isWorking: true, loadKg: 120, reps: 5, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-21T09:50:00Z" },
    ],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [],
    videos: [],
    push: { publicKey: "pk", privateKeyEnc: "enc", subs: [{ userId: "u-c1", endpoint: "https://example.com/push", keys: { p256dh: "a", auth: "b" }, createdAt: "" }] },
  };
}

describe("學員完課觸發路由與教練週報 API", () => {
  beforeEach(() => {
    hoisted.db = makeDb();
    hoisted.pushCalls = 0;
  });

  it("學員按「完成課表」需通過單次 RPE 與時長檢查，完成最後一天時自動建立週報且測試環境不發真實 Web Push", async () => {
    hoisted.role = "student";
    hoisted.profileId = "s1";

    // 未填單次 RPE 時伺服器拒絕標記完成
    const badRes = await postDayStatus(
      new Request("http://localhost/api/student/day-status", {
        method: "POST",
        body: JSON.stringify({ dayId: "d2", action: "complete" }),
      }),
    );
    expect(badRes.status).toBe(400);
    expect(hoisted.db.studentWeeklyReports ?? []).toHaveLength(0);

    // 填妥單次 RPE 與訓練時長後完成本週最後一天，自動建立週報
    const res = await postDayStatus(
      new Request("http://localhost/api/student/day-status", {
        method: "POST",
        body: JSON.stringify({ dayId: "d2", action: "complete", sessionRpe: 8, sessionMinutes: 70 }),
      }),
    );
    expect(res.status).toBe(200);
    expect(hoisted.db.studentWeeklyReports).toHaveLength(1);
    expect(hoisted.db.studentWeeklyReports![0].trigger).toBe("auto");
    expect(hoisted.db.studentWeeklyReports![0].report.srpe.weeklyLoadAu).toBe(560);
    expect(hoisted.pushCalls).toBe(0);

    // 教練端讀取該週報
    hoisted.role = "coach";
    hoisted.profileId = "c1";
    const getRes = await getReport(
      new Request("http://localhost/api/coach/student-weekly-report?studentId=s1&week=2026-12-21"),
    );
    expect(getRes.status).toBe(200);
    const data = await getRes.json();
    expect(data.stored.version).toBe(1);
    expect(data.report.completion.isComplete).toBe(true);

    // 教練手動重新產生：原地替換且 version 遞增為 2
    const postRes = await postReport(
      new Request("http://localhost/api/coach/student-weekly-report", {
        method: "POST",
        body: JSON.stringify({ studentId: "s1", week: "2026-12-21" }),
      }),
    );
    expect(postRes.status).toBe(200);
    const postData = await postRes.json();
    expect(postData.stored.version).toBe(2);
    expect(hoisted.db.studentWeeklyReports).toHaveLength(1);
  });

  it("教練不能讀取或產生非自己名下學員的週報", async () => {
    hoisted.role = "coach";
    hoisted.profileId = "c1";
    const r1 = await getReport(
      new Request("http://localhost/api/coach/student-weekly-report?studentId=s-other&week=2026-12-21"),
    );
    expect(r1.status).toBe(404);

    const r2 = await postReport(
      new Request("http://localhost/api/coach/student-weekly-report", {
        method: "POST",
        body: JSON.stringify({ studentId: "s-other", week: "2026-12-21" }),
      }),
    );
    expect(r2.status).toBe(404);
  });
});
