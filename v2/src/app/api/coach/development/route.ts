import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { buildDevelopment, parsePlan } from "@/lib/development";
import { fail, jsonBody } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

/** 學員發展檔案（教練用，只做規劃與提示）。GET 讀取並算出提示；PUT 儲存教練編輯的檔案。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (canAccessStudent(db, gate.user, sid) && db.students.some((s) => s.id === sid) ? buildDevelopment(db, sid, todayTaipei()) : null));
  return out ? NextResponse.json(out, noStore) : fail("找不到學員", 404);
}

export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const { value, errors } = parsePlan(await jsonBody(req), () => newId("blk"));
  if (!value) return fail(errors.join("；"));
  const out = await mutateDb((db) => {
    if (!canAccessStudent(db, gate.user, sid)) return null;
    const s = db.students.find((x) => x.id === sid);
    if (!s) return null;
    s.development = { ...value, updatedAt: new Date().toISOString() };
    return buildDevelopment(db, sid, todayTaipei());
  });
  return out ? NextResponse.json(out, noStore) : fail("找不到學員", 404);
}
