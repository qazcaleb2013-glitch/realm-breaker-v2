import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";
import { lastTrainedWeek, nextPlanWeek } from "@/lib/next-week";

/** 開新週期從哪週開始：學員最後實際練的那週的下一週（不看日曆）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const r = await readDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return null;
    return { lastTrained: lastTrainedWeek(db, sid), nextWeek: nextPlanWeek(db, sid, todayTaipei()) };
  });
  return r ? NextResponse.json(r, { headers: { "cache-control": "no-store" } }) : fail("找不到學員", 404);
}
