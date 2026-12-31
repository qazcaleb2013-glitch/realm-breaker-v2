import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { requireRole } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import {
  buildEvalWebhookPayloads,
  evalWebhookConfigured,
  scheduleEvalWebhooks,
  type EvalWebhookPayload,
} from "@/lib/eval-webhook";
import { fail, jsonBody, str } from "@/lib/http";
import { MANUAL_MINUTES, validateSessionMinutes, validateSessionRpe } from "@/lib/input-validation";
import { dayTiming } from "@/lib/session-timing";
import {
  syncStudentWeeklyReport,
  type StudentWeeklyReportRecord,
} from "@/lib/student-weekly-report";
import { coachUserIdForStudent, notifyCoachWeeklyReport } from "@/lib/weekly-report-notify";

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

/**
 * 學員標記這一天的狀態：
 * - complete = 按「完成課表」（必填單次 RPE 0 或 4 至 10、級距 0.5；若資料庫與組間實測皆無有效時長則必填訓練時長 1 至 600 分鐘）
 * - skip = 這天沒練
 * - reopen = 取消完成／取消沒練標記
 * 按「完成課表」（或「這天沒練」且同週其餘日皆已按「完成課表」）處理完當週最後一天時，自動產生學員週報並通知教練。
 */
export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = (await jsonBody(req)) ?? {};
  const dayId = str(body.dayId, 100);
  const action = body.action;
  if (action !== "complete" && action !== "skip" && action !== "reopen") return fail("動作不正確");
  if (!dayId) return fail("找不到這一天", 404);

  let parsedSrpe: number | null = null;
  let parsedMinutes: number | null = null;
  let parsedFeeling: number | null = null;

  if (action === "complete") {
    const rpeErr = validateSessionRpe(body.sessionRpe);
    if (rpeErr) return fail(rpeErr, 400);
    parsedSrpe = Number(body.sessionRpe);

    if (!isBlank(body.sessionMinutes)) {
      const minsErr = validateSessionMinutes(body.sessionMinutes);
      if (minsErr) return fail(minsErr, 400);
      parsedMinutes = Math.round(Number(body.sessionMinutes));
    }

    if (!isBlank(body.feeling)) {
      if (typeof body.feeling !== "number" && typeof body.feeling !== "string") {
        return fail("課後感覺需為 1 至 5 的整數", 400);
      }
      const f = Number(body.feeling);
      if (!Number.isInteger(f) || f < 1 || f > 5) return fail("課後感覺需為 1 至 5 的整數", 400);
      parsedFeeling = f;
    }
  }

  type MutateResult =
    | { error: string }
    | {
        ok: true;
        triggered: boolean;
        record: StudentWeeklyReportRecord | null;
        coachUserId: string | null;
        evalWebhooks: EvalWebhookPayload[];
      }
    | null;

  const origin = appOrigin(req);
  const webhookReady = evalWebhookConfigured();

  const res = await mutateDb(
    (db): MutateResult => {
      const day = db.days.find((d) => d.id === dayId && d.studentId === sid);
      if (!day) return null;

      const buildFirstTimeWebhooks = (
        triggered: boolean,
        record: StudentWeeklyReportRecord | null,
        nowIso: string,
      ): EvalWebhookPayload[] => {
        if (!triggered || !record || record.evalWebhookSentAt || !webhookReady) return [];
        const payloads = buildEvalWebhookPayloads(db, record, origin);
        record.evalWebhookSentAt = nowIso;
        if (payloads.some((p) => p.event === "cycle_complete")) {
          record.evalCycleWebhookSentAt = nowIso;
        }
        return payloads;
      };

      if (action === "complete") {
        let finalMinutes = parsedMinutes;
        if (finalMinutes === null) {
          if (
            typeof day.sessionMinutes === "number" &&
            day.sessionMinutes >= MANUAL_MINUTES.min &&
            day.sessionMinutes <= MANUAL_MINUTES.max
          ) {
            finalMinutes = Math.round(day.sessionMinutes);
          } else {
            const timing = dayTiming(db, day.id);
            if (
              timing &&
              !timing.capped &&
              timing.minutes >= 5 &&
              timing.minutes <= MANUAL_MINUTES.max
            ) {
              finalMinutes = timing.minutes;
            }
          }
        }
        if (finalMinutes === null) {
          return { error: "請輸入訓練時長（1 至 600 分鐘）" };
        }

        const now = new Date();
        const nowIso = now.toISOString();
        day.completedAt = nowIso;
        day.skipped = false;
        day.sessionRpe = parsedSrpe;
        day.sessionMinutes = finalMinutes;
        if (parsedFeeling !== null) day.feeling = parsedFeeling;

        const synced = syncStudentWeeklyReport(db, sid, day.id, { now });
        const coachUserId = synced.triggered ? coachUserIdForStudent(db, sid) : null;
        const evalWebhooks = buildFirstTimeWebhooks(synced.triggered, synced.record, nowIso);
        return { ok: true, triggered: synced.triggered, record: synced.record, coachUserId, evalWebhooks };
      }

      if (action === "skip") {
        const now = new Date();
        const nowIso = now.toISOString();
        day.completedAt = null;
        day.skipped = true;
        const synced = syncStudentWeeklyReport(db, sid, day.id, { now });
        const coachUserId = synced.triggered ? coachUserIdForStudent(db, sid) : null;
        const evalWebhooks = buildFirstTimeWebhooks(synced.triggered, synced.record, nowIso);
        return { ok: true, triggered: synced.triggered, record: synced.record, coachUserId, evalWebhooks };
      }

      day.completedAt = null;
      day.skipped = false;
      syncStudentWeeklyReport(db, sid, day.id, { allowTrigger: false });
      return { ok: true, triggered: false, record: null, coachUserId: null, evalWebhooks: [] };
    },
    {
      skipWrite: (r) => !r || "error" in r,
    },
  );

  if (!res) return fail("找不到這一天", 404);
  if ("error" in res) return fail(res.error, 400);
  if (res.triggered) notifyCoachWeeklyReport(req, res.coachUserId, res.record);
  if (res.evalWebhooks.length > 0) scheduleEvalWebhooks(res.evalWebhooks);
  return NextResponse.json({ ok: true, weekTriggered: res.triggered });
}
