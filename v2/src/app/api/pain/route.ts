import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { addDays, todayTaipei } from "@/lib/dates";
import { fail, jsonBody } from "@/lib/http";
import { parsePain, persistentPains } from "@/lib/pain";
import { canAccessStudent } from "@/lib/videos";

/** 不適回報：學員看自己；教練帶 studentId。回傳近 28 天的回報與「持續不適」。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const today = todayTaipei();
  const out = await readDb((db) => {
    if (!canAccessStudent(db, user, sid)) return null;
    const from = addDays(today, -27);
    const reports = (db.pains ?? []).filter((p) => p.studentId === sid && p.date >= from).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    return { reports, persistent: persistentPains(db, sid, today), today };
  });
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}

/** 學員回報：同一天、同部位、同側再送出就覆蓋。 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "student") return fail("只有學員可以回報", 403);
  const today = todayTaipei();
  const { value, error } = parsePain((await jsonBody(req)) ?? {}, today);
  if (!value) return fail(error ?? "資料錯誤");
  const row = await mutateDb((db) => {
    db.pains ??= [];
    const found = db.pains.find((p) => p.studentId === user.profileId && p.date === value.date && p.area === value.area && p.side === value.side);
    if (found) { Object.assign(found, value); return found; }
    const next = { id: newId("pain"), studentId: user.profileId, ...value, createdAt: new Date().toISOString() };
    db.pains.push(next);
    return next;
  });
  return NextResponse.json({ report: row });
}

export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "student") return fail("只有學員可以刪除", 403);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const ok = await mutateDb((db) => {
    const i = (db.pains ?? []).findIndex((p) => p.id === id && p.studentId === user.profileId);
    if (i < 0) return false;
    db.pains!.splice(i, 1);
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這筆回報", 404);
}
