import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, weekStart } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { compareWeek } from "@/lib/week-compare";

/** 一位學員某一週排的課，和前一週比組數、容量與輔助項進退。唯讀。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const studentId = url.searchParams.get("studentId") ?? "";
  const week = url.searchParams.get("week") ?? "";
  if (!isDateKey(week)) return fail("日期格式錯誤");
  const data = await readDb((db) =>
    db.students.some((s) => s.id === studentId && s.coachId === gate.user.profileId) ? compareWeek(db, studentId, weekStart(week)) : null);
  if (!data) return fail("找不到學員", 404);
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
