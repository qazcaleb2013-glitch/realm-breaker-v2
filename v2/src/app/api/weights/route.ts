import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { liftFamilyTrend } from "@/lib/lift-family";
import { fail } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";
import { weightTrend } from "@/lib/weight-trend";

/** 實際重量走勢（每個動作每天的最重組與平均重量）。學員看自己，教練帶 ?studentId=。 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const data = await readDb((db) => (canAccessStudent(db, user, sid) ? { exercises: weightTrend(db, sid), families: liftFamilyTrend(db, sid) } : null));
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}
