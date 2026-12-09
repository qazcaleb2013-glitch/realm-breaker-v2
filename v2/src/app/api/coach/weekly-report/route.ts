import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { weeklyReport } from "@/lib/weekly-report";

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const w = new URL(req.url).searchParams.get("week");
  const today = todayTaipei();
  return NextResponse.json(await readDb((db) => weeklyReport(db, gate.user.profileId, today, isDateKey(w) ? weekStart(w) : undefined)));
}
