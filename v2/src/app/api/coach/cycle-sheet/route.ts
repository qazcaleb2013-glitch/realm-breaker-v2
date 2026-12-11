import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { buildCycleSheet } from "@/lib/cycle-sheet";
import { readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";

/** 週期總表：整個週期每週排定的課橫向攤開，只呈現不判讀。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams;
  const sid = q.get("studentId") ?? "";
  const cycleId = q.get("cycleId");
  const data = await readDb((db) =>
    db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? buildCycleSheet(db, sid, todayTaipei(), cycleId) : null);
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}
