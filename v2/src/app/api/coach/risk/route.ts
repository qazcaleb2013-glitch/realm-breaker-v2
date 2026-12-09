import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { teamRisk } from "@/lib/risk";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  return NextResponse.json({ students: await readDb((db) => teamRisk(db, gate.user.profileId, todayTaipei())) });
}
