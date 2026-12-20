import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { todayTaipei, weekStart } from "@/lib/dates";
import { coachPlanStatus } from "@/lib/plan-status";

/**
 * 教練所有學員的排課燈號。
 * 不帶 week：每位學員看「他的下一週」＝最後實際練的那週的下一週（不看日曆）。帶 week=YYYY-MM-DD 就都看那週。
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams.get("week") ?? "";
  const week = /^\d{4}-\d{2}-\d{2}$/.test(q) ? weekStart(q) : null;
  const today = todayTaipei();
  const students = await readDb((db) => coachPlanStatus(db, gate.user.profileId, week, today));
  return NextResponse.json({ students }, { headers: { "cache-control": "no-store" } });
}
