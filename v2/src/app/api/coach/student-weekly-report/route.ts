import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { evalWebhookConfigured } from "@/lib/eval-webhook";
import { geminiEnabled } from "@/lib/gemini";
import { fail, jsonBody, num, str } from "@/lib/http";
import {
  DEFAULT_OVERRUN_THRESHOLD_PCT,
  availableReportWeeks,
  buildStudentWeeklyReport,
  defaultReportWeek,
  isStudentWeekComplete,
  reportInputHash,
  saveManualStudentWeeklyReport,
  type CachedWeeklyAiSummary,
  type StudentWeeklyReport,
} from "@/lib/student-weekly-report";
import type { StudentWeeklyEvaluationRecord } from "@/lib/types";

export interface StudentWeekOption {
  week: string;
  end: string;
  label: string;
  isComplete: boolean;
  hasStored: boolean;
}

export interface StoredReportMeta {
  id: string;
  version: number;
  trigger: "auto" | "manual";
  firstCompletedAt: string | null;
  generatedAt: string;
  stale: boolean;
  aiSummary: CachedWeeklyAiSummary | null;
  evalWebhookSentAt: string | null;
  evalCycleWebhookSentAt: string | null;
}

export interface StudentWeeklyReportResponse {
  students: { id: string; name: string }[];
  studentId: string | null;
  week: string;
  availableWeeks: StudentWeekOption[];
  stored: StoredReportMeta | null;
  report: StudentWeeklyReport | null;
  aiAvailable: boolean;
  evalWebhookConfigured: boolean;
  evaluations: StudentWeeklyEvaluationRecord[];
}

const md = (d: string) => d.slice(5).replace("-", "/");

/** 讀取教練名下某位學員、某一週的學員週報（已有存檔讀存檔並檢查是否需重算，未存檔則即時預覽）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const sp = new URL(req.url).searchParams;
  const reqSid = sp.get("studentId")?.trim() ?? "";
  const reqWeek = sp.get("week")?.trim() ?? "";
  const rawOverrun = sp.get("overrunPct");
  const parsedOverrun = rawOverrun ? Number(rawOverrun) : DEFAULT_OVERRUN_THRESHOLD_PCT;
  const overrunThresholdPct =
    Number.isFinite(parsedOverrun) && parsedOverrun >= 5 && parsedOverrun <= 100
      ? Math.round(parsedOverrun)
      : DEFAULT_OVERRUN_THRESHOLD_PCT;
  const today = todayTaipei();

  const payload = await readDb((db): StudentWeeklyReportResponse | { forbidden: true } => {
    const students = db.students
      .filter((s) => s.coachId === coachId && s.active)
      .map((s) => ({ id: s.id, name: s.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

    if (reqSid && !db.students.some((s) => s.id === reqSid && s.coachId === coachId)) {
      return { forbidden: true };
    }

    const sid = reqSid || students[0]?.id || null;
    if (!sid) {
      const w = isDateKey(reqWeek) ? weekStart(reqWeek) : weekStart(today);
      return {
        students,
        studentId: null,
        week: w,
        availableWeeks: [],
        stored: null,
        report: null,
        aiAvailable: geminiEnabled(),
        evalWebhookConfigured: evalWebhookConfigured(),
        evaluations: [],
      };
    }

    const week = isDateKey(reqWeek) ? weekStart(reqWeek) : defaultReportWeek(db, sid, today);
    const weeks = availableReportWeeks(db, sid, today);
    if (!weeks.includes(week)) weeks.unshift(week);
    weeks.sort((a, b) => b.localeCompare(a));

    const storedSet = new Set(
      (db.studentWeeklyReports ?? []).filter((r) => r.studentId === sid).map((r) => r.week),
    );
    const availableWeeks: StudentWeekOption[] = weeks.slice(0, 24).map((w) => {
      const end = addDays(w, 6);
      const cyc = cycleWeekOf(db.cycles, sid, w);
      const prefix = cyc ? `W${cyc.weekNo} · ` : "";
      return {
        week: w,
        end,
        label: `${prefix}${md(w)} 至 ${md(end)}`,
        isComplete: isStudentWeekComplete(db, sid, w),
        hasStored: storedSet.has(w),
      };
    });

    const liveReport = buildStudentWeeklyReport(db, sid, week, today, { overrunThresholdPct });
    const liveHash = reportInputHash(liveReport);
    const rec = (db.studentWeeklyReports ?? []).find((r) => r.studentId === sid && r.week === week) ?? null;
    const isDefaultOverrun = overrunThresholdPct === DEFAULT_OVERRUN_THRESHOLD_PCT;

    const stored: StoredReportMeta | null = rec
      ? {
          id: rec.id,
          version: rec.version,
          trigger: rec.trigger,
          firstCompletedAt: rec.firstCompletedAt,
          generatedAt: rec.generatedAt,
          stale: rec.inputHash !== liveHash,
          aiSummary:
            isDefaultOverrun && rec.aiSummary && rec.aiSummary.inputHash === rec.inputHash
              ? rec.aiSummary
              : null,
          evalWebhookSentAt: rec.evalWebhookSentAt ?? null,
          evalCycleWebhookSentAt: rec.evalCycleWebhookSentAt ?? null,
        }
      : null;

    const report = rec && isDefaultOverrun && !stored?.stale ? rec.report : liveReport;
    const evaluations = [...(db.studentWeeklyEvaluations ?? [])]
      .filter((ev) => ev.studentId === sid && ev.week === week)
      .sort((a, b) => (a.event === b.event ? 0 : a.event === "weekly_report_ready" ? -1 : 1));

    return {
      students,
      studentId: sid,
      week,
      availableWeeks,
      stored,
      report,
      aiAvailable: geminiEnabled(),
      evalWebhookConfigured: evalWebhookConfigured(),
      evaluations,
    };
  });

  if ("forbidden" in payload) return fail("找不到這位學員", 404);
  return NextResponse.json(payload);
}

/** 教練手動產生或重新產生並儲存指定學員與週次的週報（取代同週舊版並將 version + 1）。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  const rawWeek = str(body.week, 20);
  const rawOverrun = num(body.overrunThresholdPct);
  const overrunThresholdPct =
    rawOverrun !== null && rawOverrun >= 5 && rawOverrun <= 100
      ? Math.round(rawOverrun)
      : DEFAULT_OVERRUN_THRESHOLD_PCT;
  if (!sid) return fail("請選擇學員");
  const today = todayTaipei();

  const record = await mutateDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === coachId)) return null;
    return saveManualStudentWeeklyReport(db, sid, rawWeek, { today, overrunThresholdPct });
  });

  if (!record) return fail("找不到這位學員", 404);
  return NextResponse.json({
    stored: {
      id: record.id,
      version: record.version,
      trigger: record.trigger,
      firstCompletedAt: record.firstCompletedAt,
      generatedAt: record.generatedAt,
      stale: false,
      aiSummary: record.aiSummary ?? null,
      evalWebhookSentAt: record.evalWebhookSentAt ?? null,
      evalCycleWebhookSentAt: record.evalCycleWebhookSentAt ?? null,
    } satisfies StoredReportMeta,
    report: record.report,
    aiAvailable: geminiEnabled(),
    evalWebhookConfigured: evalWebhookConfigured(),
  });
}
