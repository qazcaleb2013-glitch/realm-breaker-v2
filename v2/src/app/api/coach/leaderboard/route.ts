import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { leaderboard } from "@/lib/leaderboard";
import { allBoards } from "@/lib/boards";
import { LEADERBOARD_ENABLED } from "@/lib/features";

/** 教練看全部；學員預設看得到（教練可關閉），只給名字與分數，自己那一列另外給三項與體重。 */
export async function GET() {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  if (!LEADERBOARD_ENABLED) return fail("排行榜目前關閉中", 403);
  const out = await readDb((db) => {
    const formula = db.leaderboardFormula ?? "dots";
    if (user.role === "coach") return { rows: leaderboard(db, user.profileId, formula), boards: allBoards(db, user.profileId, formula), public: db.leaderboardPublic !== false, formula };
    const me = db.students.find((s) => s.id === user.profileId);
    if (!me || db.leaderboardPublic === false) return { rows: [], public: false, formula };
    return {
      rows: leaderboard(db, me.coachId, formula).map((r) => (r.id === me.id ? r : { id: r.id, name: r.name, score: r.score })),
      boards: allBoards(db, me.coachId, formula), public: true, formula, meId: me.id,
    };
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
    if (body.formula === "dots" || body.formula === "gl") db.leaderboardFormula = body.formula;
    const sid = str(body.studentId, 100);
    const s = db.students.find((x) => x.id === sid && x.coachId === user.profileId);
    if (s && (body.sex === "M" || body.sex === "F")) s.sex = body.sex;
  });
  return NextResponse.json({ ok: true });
}
