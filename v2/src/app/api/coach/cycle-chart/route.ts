import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { cycleChart } from "@/lib/cycle-chart";

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const id = new URL(req.url).searchParams.get("cycleId") ?? "";
  const weeks = await readDb((db) => {
    const c = db.cycles.find((x) => x.id === id);
    if (!c || !db.students.some((s) => s.id === c.studentId && s.coachId === gate.user.profileId)) return null;
    return cycleChart(db, id);
  });
  if (!weeks) return fail("找不到週期", 404);
  return NextResponse.json({ weeks });
}
