import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { trainingCalendar } from "@/lib/calendar";
import { readDb } from "@/lib/db";

/** 學員：最近 12 週的訓練日曆（熱力圖）。 */
export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  return NextResponse.json(await readDb((db) => trainingCalendar(db, sid)));
}
