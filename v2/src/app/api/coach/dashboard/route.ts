import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { buildDashboard } from "@/lib/coach-dashboard";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";

/** 教練儀表板：狀態本週 vs 上週、RPE 目標 vs 實際、主項推進、需要注意的事。只讀，不改資料。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? buildDashboard(db, sid, todayTaipei()) : null));
  if (!out) return fail("找不到學員", 404);
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
