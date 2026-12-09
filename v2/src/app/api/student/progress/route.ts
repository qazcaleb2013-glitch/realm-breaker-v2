import { NextResponse } from "next/server";
import { weeklyProgress } from "@/lib/analytics";
import { currentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";

/** 學員看自己；教練帶 studentId 看自己的學員（試舉建議用）。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  if (!(await readDb((db) => canAccessStudent(db, user, sid)))) return fail("找不到學員", 404);
  return NextResponse.json({ weeks: await readDb((db) => weeklyProgress(db, sid)) });
}
