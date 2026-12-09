import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { applyDeload, deloadAdvice } from "@/lib/deload";
import { fail, jsonBody, str } from "@/lib/http";

async function own(coachId: string, sid: string) {
  return readDb((db) => db.students.some((s) => s.id === sid && s.coachId === coachId));
}

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  if (!(await own(gate.user.profileId, sid))) return fail("找不到學員", 404);
  return NextResponse.json(await readDb((db) => deloadAdvice(db, sid, todayTaipei())));
}

/** 把指定週（還沒記錄的主項）組數減 40%。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const sid = str(body?.studentId, 100);
  if (!isDateKey(body?.week)) return fail("缺少週起始日");
  if (!(await own(gate.user.profileId, sid))) return fail("找不到學員", 404);
  const n = await mutateDb((db) => applyDeload(db, sid, weekStart(body.week as string)));
  return n ? NextResponse.json({ changed: n }) : fail("那一週沒有可以減量的主項（還沒排課，或已經記錄）");
}
