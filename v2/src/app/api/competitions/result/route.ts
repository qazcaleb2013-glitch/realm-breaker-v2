import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";

const lift = (v: unknown) => { const n = Number(v); return v !== "" && v != null && Number.isFinite(n) && n >= 0 && n <= 500 ? n : null; };

/**
 * 登錄賽後成績（每項成功的最好一把＋過磅體重）。學員登錄自己的；教練登錄自己學員的。
 * 比賽日期還沒到不能登錄。帶 clear: true 就清掉。排行榜只用這裡的成績。
 */
export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const body = (await jsonBody(req)) ?? {};
  const sid = user.role === "student" ? user.profileId : str(body.studentId, 100);
  if (!(await readDb((db) => canAccessStudent(db, user, sid)))) return fail("找不到學員", 404);
  const id = str(body.id, 100);
  const clear = body.clear === true;
  const squat = lift(body.squat), bench = lift(body.bench), deadlift = lift(body.deadlift);
  const bw = Number(body.bodyweightKg);
  if (!clear) {
    if (squat === null || bench === null || deadlift === null) return fail("三項都要填（沒有成功的那把填 0）");
    if (!Number.isFinite(bw) || bw < 30 || bw > 250) return fail("過磅體重請填 30 至 250 kg");
  }
  const err = await mutateDb((db) => {
    const c = (db.competitions ?? []).find((x) => x.id === id && x.studentId === sid);
    if (!c) return "找不到這場比賽";
    if (clear) { delete c.result; c.updatedAt = new Date().toISOString(); return ""; }
    if (c.date > todayTaipei()) return "比賽還沒到，賽後才能登錄成績";
    c.result = { bodyweightKg: bw, squat: squat!, bench: bench!, deadlift: deadlift!, reportedBy: user.role, at: new Date().toISOString() };
    c.updatedAt = c.result.at;
    return "";
  });
  return err ? fail(err, 400) : NextResponse.json({ ok: true });
}
