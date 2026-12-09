import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { MODEL_LIFTS, personalModel, PRIOR_P5_MAX, PRIOR_P5_MIN, type ModelLift } from "@/lib/personal-model";
import { canAccessStudent } from "@/lib/videos";

/** 學員自己的個人化模型（學員看自己；教練帶 studentId）。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (canAccessStudent(db, user, sid) ? personalModel(db, sid, todayTaipei()) : null));
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}

/** 教練調整某一項的 RPE 表起點（RPE 10 做 5 下 = 幾 %）。p5 = null 恢復預設。只改起點，不會改課表。 */
export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "coach") return fail("只有教練可以調整", 403);
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const body = ((await jsonBody(req)) ?? {}) as { lift?: string; p5?: unknown };
  const lift = body.lift as ModelLift;
  if (!MODEL_LIFTS.includes(lift)) return fail("項目錯誤");
  const p5 = body.p5 === null ? null : Number(body.p5);
  if (p5 !== null && !(p5 >= PRIOR_P5_MIN && p5 <= PRIOR_P5_MAX)) return fail(`需在 ${PRIOR_P5_MIN * 100}%–${PRIOR_P5_MAX * 100}%`);
  const ok = await mutateDb((db) => {
    if (!canAccessStudent(db, user, sid)) return false;
    const s = db.students.find((x) => x.id === sid);
    if (!s) return false;
    const next = { ...(s.rpePriors ?? {}) };
    if (p5 === null) delete next[lift];
    else next[lift] = Math.round(p5 * 1000) / 1000;
    s.rpePriors = next;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到學員", 404);
}
