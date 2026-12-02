import { NextResponse } from "next/server";
import { weeklyProgress } from "@/lib/analytics";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  return NextResponse.json({ weeks: await readDb((db) => weeklyProgress(db, sid)) });
}
