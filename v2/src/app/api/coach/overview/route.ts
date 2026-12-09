import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { coachOverview } from "@/lib/overview";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const rows = await readDb((db) => coachOverview(db, gate.user.profileId, todayTaipei()));
  return NextResponse.json({ students: rows });
}
