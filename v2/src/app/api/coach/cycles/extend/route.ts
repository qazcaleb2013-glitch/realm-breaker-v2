import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { extendCycle } from "@/lib/cycle-actions";
import { mutateDb } from "@/lib/db";
import { isDateKey } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";

/**
 * 延長一週：週期總週數 +1，並把最後一週的課表複製到新的一週。
 * body: { studentId, cycleId, week }，week 是正在看的最後一週起始日。
 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  const cycleId = str(body.cycleId, 100);
  if (!isDateKey(body.week)) return fail("缺少週起始日");

  const result = await mutateDb((db) => extendCycle(db, gate.user.profileId, sid, cycleId, body.week as string));
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, saved: result.saved, week: result.week, weeks: result.weeks });
}
