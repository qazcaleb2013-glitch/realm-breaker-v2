import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail, jsonBody } from "@/lib/http";
import { parseProfile } from "@/lib/profile";
import { canAccessStudent } from "@/lib/videos";

/** 基本資料（生日、身高、體重、開始訓練年份）：學員看／改自己；教練帶 studentId。 */
async function target(req: Request) {
  const user = await currentUser();
  if (!user) return { error: fail("請先登入", 401) };
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  return { user, sid };
}

export async function GET(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  const out = await readDb((db) => (canAccessStudent(db, t.user, t.sid) ? { profile: db.students.find((s) => s.id === t.sid)?.profile ?? null } : null));
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}

export async function PUT(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  const { value, errors } = parseProfile((await jsonBody(req)) ?? {}, todayTaipei());
  if (!value) return fail(errors.join("；"));
  const saved = await mutateDb((db) => {
    if (!canAccessStudent(db, t.user, t.sid)) return null;
    const s = db.students.find((x) => x.id === t.sid);
    if (!s) return null;
    s.profile = { ...value, updatedAt: new Date().toISOString() };
    return s.profile;
  });
  return saved ? NextResponse.json({ profile: saved }) : fail("找不到學員", 404);
}
