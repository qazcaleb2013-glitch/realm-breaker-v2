import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { leaderboard } from "@/lib/leaderboard";

/** 教練看全部；學員只有在教練開放時看得到（只給名字與 DOTS）。 */
export async function GET() {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const out = await readDb((db) => {
    if (user.role === "coach") return { rows: leaderboard(db, user.profileId), public: !!db.leaderboardPublic };
    const me = db.students.find((s) => s.id === user.profileId);
    if (!me || !db.leaderboardPublic) return { rows: [], public: false };
    return { rows: leaderboard(db, me.coachId).map((r) => ({ id: r.id, name: r.name, dots: r.dots })), public: true };
  });
  return NextResponse.json(out);
}

/** 教練：設學員性別、切換是否開放給學員。 */
export async function PUT(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "coach") return fail("只有教練可以設定", 403);
  const body = (await jsonBody(req)) ?? {};
  await mutateDb((db) => {
    if (typeof body.public === "boolean") db.leaderboardPublic = body.public;
    const sid = str(body.studentId, 100);
    const s = db.students.find((x) => x.id === sid && x.coachId === user.profileId);
    if (s && (body.sex === "M" || body.sex === "F")) s.sex = body.sex;
  });
  return NextResponse.json({ ok: true });
}
