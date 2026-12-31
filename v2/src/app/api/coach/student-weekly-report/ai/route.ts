import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { mutateDb, newId, readDb } from "@/lib/db";
import { geminiEnabled } from "@/lib/gemini";
import { fail } from "@/lib/http";
import {
  buildStudentWeeklyReport,
  defaultReportWeek,
  reportInputHash,
} from "@/lib/student-weekly-report";
import { generateWeeklyReportAiSummary } from "@/lib/student-weekly-report-ai";

/**
 * 非同步載入學員週報的 Gemini 摘要（2 到 4 句繁體中文：整體結論＋下週最值得改的 1 到 2 件事）。
 * - 若資料庫已快取相同 inputHash 的摘要，直接回傳不重打 API；
 * - 外部網路呼叫在 mutateDb 佇列之外執行，絕不阻塞資料庫寫入或週報畫面；
 * - 沒有 GEMINI_API_KEY、429、逾時或數字校驗未過時一律靜默回傳 { ai: null }。
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const sp = new URL(req.url).searchParams;
  const sid = sp.get("studentId")?.trim() ?? "";
  const rawWeek = sp.get("week")?.trim() ?? "";
  if (!sid) return fail("缺少學員代號");
  const today = todayTaipei();

  const snapshot = await readDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === coachId)) return null;
    const week = isDateKey(rawWeek) ? weekStart(rawWeek) : defaultReportWeek(db, sid, today);
    const rec = (db.studentWeeklyReports ?? []).find((r) => r.studentId === sid && r.week === week) ?? null;
    const report = buildStudentWeeklyReport(db, sid, week, today);
    const inputHash = reportInputHash(report);
    const cached =
      rec?.aiSummary && rec.aiSummary.inputHash === inputHash ? rec.aiSummary : null;
    return { week, report, inputHash, cached };
  });

  if (!snapshot) return fail("找不到這位學員", 404);
  if (snapshot.cached) return NextResponse.json({ ai: snapshot.cached });
  if (!geminiEnabled()) return NextResponse.json({ ai: null });

  const ai = await generateWeeklyReportAiSummary(snapshot.report, snapshot.inputHash);
  if (!ai) return NextResponse.json({ ai: null });

  await mutateDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === coachId)) return;
    const list = db.studentWeeklyReports ?? (db.studentWeeklyReports = []);
    const existing = list.find((r) => r.studentId === sid && r.week === snapshot.week);
    if (existing) {
      // 只在資料未在呼叫期間大幅變動時寫入快取；若剛被更新，更新為最新 hash 的快照
      if (existing.inputHash === snapshot.inputHash) {
        existing.aiSummary = ai;
      }
      return;
    }
    list.push({
      id: newId("swr"),
      studentId: sid,
      week: snapshot.week,
      version: 1,
      trigger: "manual",
      firstCompletedAt: snapshot.report.completion.isComplete ? ai.generatedAt : null,
      generatedAt: ai.generatedAt,
      inputHash: snapshot.inputHash,
      report: snapshot.report,
      aiSummary: ai,
    });
  });

  return NextResponse.json({ ai });
}
