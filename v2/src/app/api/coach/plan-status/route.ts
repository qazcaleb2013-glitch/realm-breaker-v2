import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { weekStart } from "@/lib/dates";
import { teamFatigue } from "@/lib/fatigue";
import { planClock } from "@/lib/plan-clock";
import { coachPlanStatus } from "@/lib/plan-status";

/**
 * 教練所有學員的排課燈號，加上最近一次結算週的整體疲勞。
 * 不帶 week：平常看本週，週六晚上起看下週（不管學員這週練了幾天）。帶 week=YYYY-MM-DD 就都看那週。
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams.get("week") ?? "";
  const clock = planClock();
  const week = /^\d{4}-\d{2}-\d{2}$/.test(q) ? weekStart(q) : clock.planWeek;
  const data = await readDb((db) => ({
    students: coachPlanStatus(db, gate.user.profileId, week),
    fatigue: teamFatigue(db, gate.user.profileId, clock.settledWeek),
  }));
  return NextResponse.json({ week, settling: clock.settling, ...data }, { headers: { "cache-control": "no-store" } });
}
