import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { readinessLight } from "@/lib/readiness-light";
import { canAccessStudent } from "@/lib/videos";

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (canAccessStudent(db, user, sid) ? { light: readinessLight(db.readiness.filter((r) => r.studentId === sid), todayTaipei()) } : null));
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}
