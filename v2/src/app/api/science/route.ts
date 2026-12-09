import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fitnessFatigue } from "@/lib/fitness-fatigue";
import { fail } from "@/lib/http";
import { recoveryPerformance } from "@/lib/recovery-performance";
import { selfCompare } from "@/lib/self-compare";
import { canAccessStudent } from "@/lib/videos";

/** 科學化分析：跟過去的自己比、體能－疲勞模型、恢復 vs 表現。學員看自己；教練帶 studentId。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const today = todayTaipei();
  const out = await readDb((db) => (canAccessStudent(db, user, sid)
    ? { self: selfCompare(db, sid, today), ff: fitnessFatigue(db, sid, today), recovery: recoveryPerformance(db, sid) }
    : null));
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}
