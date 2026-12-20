import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { cycleSummaries, moveWeeks, removeEmptyCycles, shiftCycle } from "@/lib/move-week";

async function ownStudent(coachId: string, studentId: string) {
  return readDb((db) => db.students.some((s) => s.id === studentId && s.coachId === coachId));
}

/**
 * 把排錯週的課表搬回來（只有教練）。
 * GET ?studentId=   這位學員每個週期有幾天課表、哪幾週有課
 * POST {studentId, action:"move", from, to, weeks}   把 from 週起的 weeks 週搬到 to 週
 * POST {studentId, action:"removeEmpty", cycleIds}   刪掉沒有任何課表的週期
 * POST {studentId, action:"shiftCycle", cycleId, weeks}   整個週期（連同已練的天和紀錄）往後挪 weeks 週，負數往前
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const studentId = new URL(req.url).searchParams.get("studentId") ?? "";
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);
  const cycles = await readDb((db) => cycleSummaries(db, studentId));
  return NextResponse.json({ cycles }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const studentId = str(body.studentId, 100);
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);
  if (body.action === "move") {
    const from = str(body.from, 10), to = str(body.to, 10);
    const weeks = typeof body.weeks === "number" ? body.weeks : 1;
    const r = await mutateDb((db) => moveWeeks(db, studentId, from, to, weeks));
    if ("error" in r) return fail(r.error);
    return NextResponse.json({ ok: true, ...r });
  }
  if (body.action === "removeEmpty") {
    const ids = Array.isArray(body.cycleIds) ? body.cycleIds.filter((x: unknown): x is string => typeof x === "string").slice(0, 100) : [];
    if (ids.length === 0) return fail("沒有選週期");
    const r = await mutateDb((db) => removeEmptyCycles(db, studentId, ids));
    return NextResponse.json({ ok: true, ...r });
  }
  if (body.action === "shiftCycle") {
    const cycleId = str(body.cycleId, 100);
    const weeks = typeof body.weeks === "number" ? body.weeks : 0;
    const r = await mutateDb((db) => shiftCycle(db, studentId, cycleId, weeks), { skipWrite: (x) => "error" in x });
    if ("error" in r) return fail(r.error);
    return NextResponse.json({ ok: true, ...r });
  }
  return fail("不認得的動作");
}
