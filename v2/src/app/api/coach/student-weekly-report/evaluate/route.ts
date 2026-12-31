import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { mutateDb } from "@/lib/db";
import {
  buildEvalWebhookPayloads,
  evalWebhookConfigured,
  scheduleEvalWebhooks,
} from "@/lib/eval-webhook";
import { fail, jsonBody, str } from "@/lib/http";
import {
  defaultReportWeek,
  saveManualStudentWeeklyReport,
} from "@/lib/student-weekly-report";

/**
 * 教練手動按下「請 AI 重新評估」：
 * `POST /api/coach/student-weekly-report/evaluate` `{ studentId, week }`
 * 確認教練權限與 Webhook 設定後，確保該週週報已存檔、記錄發送時間 `evalWebhookSentAt`，
 * 並在背景重新發送簽章 Webhook（若該週為週期最後一週且已完課則一併發送 `cycle_complete`）。
 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;

  if (!evalWebhookConfigured()) {
    return fail("尚未設定 AI 評估 Webhook 環境變數", 503);
  }

  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  const rawWeek = str(body.week, 20);
  if (!sid) return fail("請選擇學員", 400);

  const origin = appOrigin(req);
  const now = new Date();
  const nowIso = now.toISOString();
  const today = todayTaipei(now);

  const res = await mutateDb(
    (db) => {
      if (!db.students.some((s) => s.id === sid && s.coachId === coachId)) return null;
      const week = isDateKey(rawWeek) ? weekStart(rawWeek) : defaultReportWeek(db, sid, today);
      const list = db.studentWeeklyReports ?? (db.studentWeeklyReports = []);
      let rec = list.find((r) => r.studentId === sid && r.week === week) ?? null;
      if (!rec) {
        rec = saveManualStudentWeeklyReport(db, sid, week, { today, now });
      }
      if (!rec) return null;

      const payloads = buildEvalWebhookPayloads(db, rec, origin);
      rec.evalWebhookSentAt = nowIso;
      if (payloads.some((p) => p.event === "cycle_complete")) {
        rec.evalCycleWebhookSentAt = nowIso;
      }
      return {
        reportId: rec.id,
        week: rec.week,
        evalWebhookSentAt: nowIso,
        payloads,
      };
    },
    {
      skipWrite: (r) => r === null,
    },
  );

  if (!res) return fail("找不到這位學員", 404);
  scheduleEvalWebhooks(res.payloads);
  return NextResponse.json({
    ok: true,
    reportId: res.reportId,
    week: res.week,
    evalWebhookSentAt: res.evalWebhookSentAt,
    events: res.payloads.map((p) => p.event),
  });
}
