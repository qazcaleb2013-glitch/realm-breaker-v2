import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { ATTEMPT_LIFTS, parseThree } from "@/lib/attempts";
import { canAccessStudent } from "@/lib/videos";

/** 教練：存試舉／公布。學員：回報每把成功與否（只在公布後）。 */
export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const body = (await jsonBody(req)) ?? {};
  const sid = user.role === "student" ? user.profileId : str(body.studentId, 100);
  if (!(await readDb((db) => canAccessStudent(db, user, sid)))) return fail("找不到學員", 404);
  const id = str(body.id, 100);
  const ok = await mutateDb((db) => {
    const c = (db.competitions ?? []).find((x) => x.id === id && x.studentId === sid);
    if (!c) return "找不到這場比賽";
    if (user.role === "coach") {
      const a = (body.attempts ?? {}) as Record<string, unknown>;
      c.attempts = {};
      for (const l of ATTEMPT_LIFTS) { const v = parseThree(a[l]); if (v) c.attempts[l] = v; }
      if (typeof body.published === "boolean") c.attemptsPublished = body.published;
    } else {
      if (!c.attemptsPublished) return "教練還沒公布試舉";
      const r = (body.results ?? {}) as Record<string, unknown>;
      c.results = {};
      for (const l of ATTEMPT_LIFTS) {
        const v = r[l];
        if (Array.isArray(v) && v.length === 3) c.results[l] = v.map((x) => (x === true ? true : x === false ? false : null));
      }
    }
    c.updatedAt = new Date().toISOString();
    return "";
  });
  if (ok) return fail(ok, 404);
  return NextResponse.json({ ok: true });
}
