import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleOverview } from "@/lib/cycle-overview";
import { readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";

/** 中週期逐週數據（只呈現，不判讀）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams;
  const sid = q.get("studentId") ?? "";
  const cycleId = q.get("cycleId");
  const data = await readDb((db) =>
    db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? cycleOverview(db, sid, todayTaipei(), cycleId) : null);
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}
