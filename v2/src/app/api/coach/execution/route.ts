import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { studentExecution } from "@/lib/execution";
import { fail } from "@/lib/http";

/** 學員課表執行情況（每天排了什麼、實際做了什麼）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const days = await readDb((db) => (db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? studentExecution(db, sid) : null));
  return days ? NextResponse.json({ days }) : fail("找不到學員", 404);
}
