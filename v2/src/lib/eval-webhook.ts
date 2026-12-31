import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { cycleWeekOf, isLastCycleWeek } from "@/lib/cycles";
import type { StudentWeeklyReportRecord } from "@/lib/student-weekly-report";
import type { Database, WeeklyEvaluationEvent } from "@/lib/types";

export type EvalWebhookEvent = WeeklyEvaluationEvent;

export interface EvalWebhookPayload {
  event: EvalWebhookEvent;
  studentId: string;
  week: string;
  reportId: string;
  appOrigin: string;
  cycleId?: string;
}

const DEFAULT_WEBHOOK_TIMEOUT_MS = 8000;

export function evalWebhookConfigured(
  env: { url?: string; secret?: string } = {},
): boolean {
  const url = (env.url ?? process.env.RB_EVAL_WEBHOOK_URL ?? "").trim();
  const secret = (env.secret ?? process.env.RB_EVAL_WEBHOOK_SECRET ?? "").trim();
  return Boolean(url && secret);
}

/**
 * 產生 Stripe 風格簽章：
 * Header 格式：`t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`
 */
export function signEvalWebhook(
  rawBody: string,
  secret: string,
  unixSeconds = Math.floor(Date.now() / 1000),
): { timestamp: number; signature: string; header: string } {
  const t = Math.floor(unixSeconds);
  const signature = createHmac("sha256", secret)
    .update(`${t}.${rawBody}`, "utf8")
    .digest("hex");
  return {
    timestamp: t,
    signature,
    header: `t=${t},v1=${signature}`,
  };
}

/** 驗證 `X-RB-Signature` 簽章（供測試與接收端校驗使用）。 */
export function verifyEvalWebhookSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header
      .split(",")
      .map((kv) => kv.trim().split("=", 2))
      .filter((pair): pair is [string, string] => pair.length === 2),
  );
  const t = Number(parts.t);
  const v1 = parts.v1 ?? "";
  if (!Number.isInteger(t) || t <= 0 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const expected = signEvalWebhook(rawBody, secret, t).signature;
  const a = Buffer.from(v1.toLowerCase(), "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * 依當週週報與週期資料建立應發送的評估事件：
 * 1. `weekly_report_ready`
 * 2. 若該週屬於某個 `db.cycles` 訓練週期的最後一週（`isLastCycleWeek`），且該週已完成訓練，額外附帶 `cycle_complete`（含 `cycleId`）。
 */
export function buildEvalWebhookPayloads(
  db: Database,
  record: StudentWeeklyReportRecord,
  appOrigin: string,
  opts: { includeCycleIfLastWeek?: boolean } = {},
): EvalWebhookPayload[] {
  const cleanOrigin = appOrigin.replace(/\/$/, "");
  const payloads: EvalWebhookPayload[] = [
    {
      event: "weekly_report_ready",
      studentId: record.studentId,
      week: record.week,
      reportId: record.id,
      appOrigin: cleanOrigin,
    },
  ];

  if (opts.includeCycleIfLastWeek !== false) {
    const cycHit = cycleWeekOf(db.cycles, record.studentId, record.week);
    if (
      cycHit &&
      isLastCycleWeek(cycHit.weekNo, cycHit.cycle.weeks) &&
      record.report.completion.isComplete
    ) {
      payloads.push({
        event: "cycle_complete",
        studentId: record.studentId,
        week: record.week,
        reportId: record.id,
        cycleId: cycHit.cycle.id,
        appOrigin: cleanOrigin,
      });
    }
  }

  return payloads;
}

export interface SendEvalWebhookOptions {
  url?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  nowMs?: number;
  /** 測試環境預設阻擋對真實環境變數網址發送請求，只有明確傳入 fetchImpl 或 allowInTest 時才執行。 */
  allowInTest?: boolean;
}

/**
 * 送出單筆簽章 Webhook POST。
 * - 若未設定 `RB_EVAL_WEBHOOK_URL` 或 `RB_EVAL_WEBHOOK_SECRET`，靜默略過。
 * - 測試環境若未注入 mock `fetchImpl`，嚴格阻擋真實網路呼叫。
 * - 短逾時且捕捉所有例外，絕不拋錯或影響學員完課。
 */
export async function sendEvalWebhook(
  payload: EvalWebhookPayload,
  opts: SendEvalWebhookOptions = {},
): Promise<{ sent: boolean; status?: number }> {
  const url = (opts.url ?? process.env.RB_EVAL_WEBHOOK_URL ?? "").trim();
  const secret = (opts.secret ?? process.env.RB_EVAL_WEBHOOK_SECRET ?? "").trim();
  if (!url || !secret) return { sent: false };

  const inTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  if (inTestEnv && !opts.fetchImpl && !opts.allowInTest) {
    return { sent: false };
  }

  const doFetch = opts.fetchImpl ?? fetch;
  const rawBody = JSON.stringify(payload);
  const unixSec = Math.floor((opts.nowMs ?? Date.now()) / 1000);
  const signed = signEvalWebhook(rawBody, secret, unixSec);
  const timeoutMs = opts.timeoutMs ?? DEFAULT_WEBHOOK_TIMEOUT_MS;

  try {
    const res = await doFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RB-Signature": signed.header,
      },
      body: rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { sent: true, status: res.status };
  } catch {
    return { sent: false };
  }
}

/**
 * 透過 Next.js `after()` 背景非同步送出評估 Webhook（Fire-and-forget），不阻塞主回應。
 */
export function scheduleEvalWebhooks(
  payloads: readonly EvalWebhookPayload[],
  opts: SendEvalWebhookOptions = {},
): void {
  if (!payloads.length) return;
  if (!evalWebhookConfigured({ url: opts.url, secret: opts.secret })) return;
  const inTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  if (inTestEnv && !opts.fetchImpl && !opts.allowInTest) return;

  try {
    after(async () => {
      await Promise.allSettled(payloads.map((p) => sendEvalWebhook(p, opts)));
    });
  } catch {
    // 若不在 Next.js request context 內，仍以背景微任務吞掉所有錯誤不阻塞
    void Promise.allSettled(payloads.map((p) => sendEvalWebhook(p, opts)));
  }
}
