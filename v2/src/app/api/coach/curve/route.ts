import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { buildCurveReport } from "@/lib/progression-curve";

/** 教練排某一週的課時，評估前一週的推進曲線。只回看法與建議，不改課表。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const sid = url.searchParams.get("studentId") ?? "";
  const raw = url.searchParams.get("week");
  if (raw && !isDateKey(raw)) return fail("日期格式錯誤");
  const week = weekStart(raw ?? todayTaipei());
  const report = await readDb((db) => (db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? buildCurveReport(db, sid, week) : null));
  return report ? NextResponse.json(report) : fail("找不到學員", 404);
}
