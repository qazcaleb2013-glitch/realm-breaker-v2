import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { historyInsights } from "@/lib/history-insights";
import { fail } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";

/** 歷史分析（過去紀錄、成長曲線、排課參考）。學員看自己；教練帶 studentId 看自己的學員。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const data = await readDb((db) => (canAccessStudent(db, user, sid) ? historyInsights(db, sid) : null));
  if (!data) return fail("找不到學員", 404);
  return NextResponse.json(data);
}
