import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import { coachPlanStatus } from "@/lib/plan-status";

/** 教練所有學員某一週的排課燈號。不帶 week 就是下週（今天所在週的下一個週一）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams.get("week") ?? "";
  const week = /^\d{4}-\d{2}-\d{2}$/.test(q) ? weekStart(q) : q === "this" ? weekStart(todayTaipei()) : addDays(weekStart(todayTaipei()), 7);
  const students = await readDb((db) => coachPlanStatus(db, gate.user.profileId, week));
  return NextResponse.json({ week, thisWeek: weekStart(todayTaipei()), students });
}
