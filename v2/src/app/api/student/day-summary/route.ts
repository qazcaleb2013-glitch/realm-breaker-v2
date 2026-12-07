import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { daySummary } from "@/lib/day-summary";
import { fail, jsonBody, num, str } from "@/lib/http";

export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const dayId = new URL(req.url).searchParams.get("dayId") ?? "";
  const summary = await readDb((db) => daySummary(db, gate.user.profileId, dayId));
  return summary ? NextResponse.json({ summary }) : fail("找不到這一天", 404);
}

/** 學員點今天的感覺（1–5）。 */
export async function PUT(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const dayId = str(body?.dayId, 100);
  const feeling = num(body?.feeling);
  if (feeling === null || !Number.isInteger(feeling) || feeling < 1 || feeling > 5) return fail("感覺需是 1–5");
  const ok = await mutateDb((db) => {
    const day = db.days.find((d) => d.id === dayId && d.studentId === gate.user.profileId);
    if (!day) return false;
    day.feeling = feeling;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這一天", 404);
}
