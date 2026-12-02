import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";
import { buildInsights } from "@/lib/insights";
import { canAccessStudent } from "@/lib/videos";

/** 訓練穩態、恢復、體重。學員看自己，教練帶 ?studentId=。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const data = await readDb((db) => (canAccessStudent(db, user, sid) ? buildInsights(db, sid, todayTaipei()) : null));
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}
