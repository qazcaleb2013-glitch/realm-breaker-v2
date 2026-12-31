import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildEvalWebhookPayloads,
  sendEvalWebhook,
  signEvalWebhook,
  verifyEvalWebhookSignature,
  type EvalWebhookPayload,
} from "@/lib/eval-webhook";
import { syncStudentWeeklyReport } from "@/lib/student-weekly-report";
import type { Database } from "@/lib/types";

describe("signEvalWebhook / verifyEvalWebhookSignature（Stripe 風格 HMAC-SHA256）", () => {
  const secret = "test-webhook-secret-key-for-unit-tests";
  const body = JSON.stringify({
    event: "weekly_report_ready",
    studentId: "s1",
    week: "2026-12-21",
    reportId: "swr-1",
    appOrigin: "https://example.vercel.app",
  });

  it("依 t=<unix seconds>,v1=<hex HMAC-SHA256(t.rawBody)> 產生簽章並可正確驗章", () => {
    const unixSec = 1767150000;
    const signed = signEvalWebhook(body, secret, unixSec);
    const expectedHex = createHmac("sha256", secret)
      .update(`${unixSec}.${body}`, "utf8")
      .digest("hex");

    expect(signed.timestamp).toBe(unixSec);
    expect(signed.signature).toBe(expectedHex);
    expect(signed.header).toBe(`t=${unixSec},v1=${expectedHex}`);
    expect(verifyEvalWebhookSignature(body, signed.header, secret)).toBe(true);
  });

  it("內文被竄改、密鑰錯誤或 Header 格式不合法時驗章失敗", () => {
    const signed = signEvalWebhook(body, secret, 1767150000);
    expect(verifyEvalWebhookSignature(`${body} `, signed.header, secret)).toBe(false);
    expect(verifyEvalWebhookSignature(body, signed.header, "wrong-secret")).toBe(false);
    expect(verifyEvalWebhookSignature(body, "t=abc,v1=1234", secret)).toBe(false);
    expect(verifyEvalWebhookSignature(body, null, secret)).toBe(false);
  });
});

describe("sendEvalWebhook 與週期最後一週事件偵測（使用 mocked fetch，不打外部網路）", () => {
  function cycleDb(weekDate: string): Database {
    return {
      users: [],
      coaches: [{ id: "c1", name: "King" }],
      students: [{ id: "s1", coachId: "c1", name: "小宇", active: true, coachNote: "" }],
      // 4 週週期：11/30 (W1), 12/07 (W2), 12/14 (W3), 12/21 (W4 = 最後一週)
      cycles: [{ id: "cy-4w", studentId: "s1", name: "四週力量區塊", startWeek: "2026-11-30", weeks: 4 }],
      days: [
        {
          id: "d1",
          studentId: "s1",
          date: weekDate,
          title: "D1",
          weekNo: 1,
          isD2: false,
          completedAt: `${weekDate}T11:00:00Z`,
          sessionRpe: 8,
          sessionMinutes: 70,
        },
      ],
      prescriptions: [
        {
          id: "p1",
          dayId: "d1",
          studentId: "s1",
          order: 0,
          exercise: "低槓深蹲",
          isMain: true,
          sets: 3,
          reps: 5,
          targetRpe: 8,
          loadMinKg: 130,
          loadMaxKg: 140,
          plannedKg: 135,
          volumeMode: "anchored",
          maxExtraSets: 0,
          note: "",
        },
      ],
      sets: [
        {
          id: "s-1",
          prescriptionId: "p1",
          studentId: "s1",
          setNo: 1,
          isWorking: true,
          loadKg: 135,
          reps: 5,
          rpe: 8,
          rpeSource: "picked",
          note: "",
          at: `${weekDate}T10:15:00Z`,
        },
      ],
      adjustments: [],
      readiness: [],
      threads: [],
      videos: [],
    };
  }

  it("非週期最後一週僅產生 weekly_report_ready；週期最後一週同時產生 weekly_report_ready 與 cycle_complete", () => {
    const dbW2 = cycleDb("2026-12-07");
    const syncW2 = syncStudentWeeklyReport(dbW2, "s1", "d1");
    expect(syncW2.triggered).toBe(true);
    const payloadsW2 = buildEvalWebhookPayloads(dbW2, syncW2.record!, "https://app.example.com/");
    expect(payloadsW2).toEqual([
      {
        event: "weekly_report_ready",
        studentId: "s1",
        week: "2026-12-07",
        reportId: syncW2.record!.id,
        appOrigin: "https://app.example.com",
      },
    ]);

    const dbW4 = cycleDb("2026-12-21");
    const syncW4 = syncStudentWeeklyReport(dbW4, "s1", "d1");
    expect(syncW4.triggered).toBe(true);
    const payloadsW4 = buildEvalWebhookPayloads(dbW4, syncW4.record!, "https://app.example.com");
    expect(payloadsW4).toEqual([
      {
        event: "weekly_report_ready",
        studentId: "s1",
        week: "2026-12-21",
        reportId: syncW4.record!.id,
        appOrigin: "https://app.example.com",
      },
      {
        event: "cycle_complete",
        studentId: "s1",
        week: "2026-12-21",
        reportId: syncW4.record!.id,
        cycleId: "cy-4w",
        appOrigin: "https://app.example.com",
      },
    ]);
  });

  it("sendEvalWebhook 缺少 URL 或 Secret 時靜默略過；設定齊全時以 mocked fetch 送出合法簽章且失敗不拋錯", async () => {
    const samplePayload: EvalWebhookPayload = {
      event: "weekly_report_ready",
      studentId: "s1",
      week: "2026-12-21",
      reportId: "swr-99",
      appOrigin: "https://preview.example.com",
    };

    const mockFetch = vi.fn(async () => new Response("ok", { status: 202 }));

    const skipped1 = await sendEvalWebhook(samplePayload, {
      url: "",
      secret: "sec",
      fetchImpl: mockFetch,
    });
    expect(skipped1.sent).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();

    const skipped2 = await sendEvalWebhook(samplePayload, {
      url: "https://hook.local/eval",
      secret: "",
      fetchImpl: mockFetch,
    });
    expect(skipped2.sent).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();

    const sent = await sendEvalWebhook(samplePayload, {
      url: "https://hook.local/eval",
      secret: "local-test-secret",
      fetchImpl: mockFetch,
      nowMs: 1767200000_000,
    });
    expect(sent).toEqual({ sent: true, status: 202 });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe("https://hook.local/eval");
    expect(calledInit.method).toBe("POST");
    const headers = calledInit.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(
      verifyEvalWebhookSignature(
        String(calledInit.body),
        headers["X-RB-Signature"],
        "local-test-secret",
      ),
    ).toBe(true);

    // 接收端斷線或拋錯時亦絕不往上拋例外
    const throwingFetch = vi.fn(async () => {
      throw new Error("connection refused");
    });
    const failed = await sendEvalWebhook(samplePayload, {
      url: "https://hook.local/eval",
      secret: "local-test-secret",
      fetchImpl: throwingFetch,
    });
    expect(failed).toEqual({ sent: false });
  });
});

describe("首次產生週報才觸發 Webhook，刷新、重算不重複觸發，教練可按「請 AI 重新評估」重送", () => {
  const hoisted = vi.hoisted(() => ({
    db: null as unknown as Database,
    role: "student" as "student" | "coach",
    profileId: "s1",
    scheduled: [] as EvalWebhookPayload[],
  }));

  vi.mock("@/lib/auth", () => ({
    requireRole: vi.fn(async (expected: "coach" | "student") => {
      if (hoisted.role !== expected) {
        return { error: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) };
      }
      return { user: { id: `u-${hoisted.profileId}`, role: hoisted.role, profileId: hoisted.profileId } };
    }),
  }));

  vi.mock("@/lib/db", () => ({
    readDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
    mutateDb: vi.fn(async (fn: (db: Database) => unknown) => fn(hoisted.db)),
    newId: (prefix: string) => `${prefix}-mock`,
  }));

  vi.mock("@/lib/eval-webhook", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/eval-webhook")>();
    return {
      ...actual,
      evalWebhookConfigured: vi.fn(() => true),
      scheduleEvalWebhooks: vi.fn((payloads: readonly EvalWebhookPayload[]) => {
        hoisted.scheduled.push(...payloads);
      }),
    };
  });

  beforeEach(() => {
    hoisted.scheduled = [];
    hoisted.role = "student";
    hoisted.profileId = "s1";
    hoisted.db = {
      users: [
        { id: "u-c1", email: "c@example.com", passwordHash: "x", name: "King", role: "coach", profileId: "c1" },
        { id: "u-s1", email: "s@example.com", passwordHash: "x", name: "學員甲", role: "student", profileId: "s1" },
      ],
      coaches: [{ id: "c1", name: "King" }],
      students: [{ id: "s1", coachId: "c1", name: "學員甲", active: true, coachNote: "" }],
      cycles: [{ id: "cy1", studentId: "s1", name: "四週週期", startWeek: "2026-11-30", weeks: 4 }],
      days: [
        {
          id: "d1",
          studentId: "s1",
          date: "2026-12-21",
          title: "D1",
          weekNo: 4,
          isD2: false,
          completedAt: "2026-12-21T10:00:00Z",
          sessionRpe: 7.5,
          sessionMinutes: 60,
        },
        {
          id: "d2",
          studentId: "s1",
          date: "2026-12-24",
          title: "D2",
          weekNo: 4,
          isD2: false,
        },
      ],
      prescriptions: [
        { id: "p1", dayId: "d1", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true, sets: 1, reps: 5, targetRpe: 8, loadMinKg: 120, loadMaxKg: 120, plannedKg: 120, volumeMode: "anchored", maxExtraSets: 0, note: "" },
        { id: "p2", dayId: "d2", studentId: "s1", order: 0, exercise: "賽推", isMain: true, sets: 1, reps: 5, targetRpe: 8, loadMinKg: 90, loadMaxKg: 90, plannedKg: 90, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      ],
      sets: [],
      adjustments: [],
      readiness: [],
      threads: [],
      videos: [],
    };
  });

  it("首次完課送出一次（含週期完成），後續修改摘要或教練重算週報不重送；按「請 AI 重新評估」才重送", async () => {
    const { POST: postDayStatus } = await import("@/app/api/student/day-status/route");
    const { PUT: putDaySummary } = await import("@/app/api/student/day-summary/route");
    const { POST: postCoachRegen } = await import("@/app/api/coach/student-weekly-report/route");
    const { POST: postCoachReEval } = await import("@/app/api/coach/student-weekly-report/evaluate/route");

    // 1. 首次完成當週（且為第 4/4 週最後一週）
    const r1 = await postDayStatus(
      new Request("https://preview.example.com/api/student/day-status", {
        method: "POST",
        body: JSON.stringify({ dayId: "d2", action: "complete", sessionRpe: 8, sessionMinutes: 65 }),
      }),
    );
    expect(r1.status).toBe(200);
    expect(hoisted.scheduled.map((p) => p.event)).toEqual(["weekly_report_ready", "cycle_complete"]);
    expect(hoisted.db.studentWeeklyReports![0].evalWebhookSentAt).toBeTruthy();

    // 2. 學員更新課後感覺（refresh）-> 不重送
    hoisted.scheduled = [];
    const r2 = await putDaySummary(
      new Request("https://preview.example.com/api/student/day-summary", {
        method: "PUT",
        body: JSON.stringify({ dayId: "d2", feeling: 5 }),
      }),
    );
    expect(r2.status).toBe(200);
    expect(hoisted.scheduled).toHaveLength(0);

    // 3. 教練按「重新產生週報」（regeneration）-> 不重送，且保留 evalWebhookSentAt
    hoisted.role = "coach";
    hoisted.profileId = "c1";
    const r3 = await postCoachRegen(
      new Request("https://preview.example.com/api/coach/student-weekly-report", {
        method: "POST",
        body: JSON.stringify({ studentId: "s1", week: "2026-12-21" }),
      }),
    );
    expect(r3.status).toBe(200);
    expect(hoisted.scheduled).toHaveLength(0);
    expect(hoisted.db.studentWeeklyReports![0].evalWebhookSentAt).toBeTruthy();

    // 4. 教練按「請 AI 重新評估」-> 明確重送 Webhook
    const r4 = await postCoachReEval(
      new Request("https://preview.example.com/api/coach/student-weekly-report/evaluate", {
        method: "POST",
        body: JSON.stringify({ studentId: "s1", week: "2026-12-21" }),
      }),
    );
    expect(r4.status).toBe(200);
    expect(hoisted.scheduled.map((p) => p.event)).toEqual(["weekly_report_ready", "cycle_complete"]);
  });
});
