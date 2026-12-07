import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { rpeAccuracy } from "@/lib/rpe-accuracy";

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => (db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? rpeAccuracy(db, sid, todayTaipei()) : null));
  return out ? NextResponse.json({ lifts: out }) : fail("找不到學員", 404);
}
