import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { teamBrief } from "@/lib/coach-brief";
import { withAiText } from "@/lib/coach-brief-ai";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";

export const maxDuration = 60;

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const today = todayTaipei();
  const briefs = await readDb((db) => teamBrief(db, gate.user.profileId, today));
  return NextResponse.json(await withAiText(briefs, today));
}
