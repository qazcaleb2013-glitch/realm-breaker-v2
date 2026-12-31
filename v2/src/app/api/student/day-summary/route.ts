import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { daySummary } from "@/lib/day-summary";
import { fail, jsonBody, num, str } from "@/lib/http";
import { validateSessionMinutes, validateSessionRpe } from "@/lib/input-validation";
import { syncStudentWeeklyReport } from "@/lib/student-weekly-report";

export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const dayId = new URL(req.url).searchParams.get("dayId") ?? "";
  const summary = await readDb((db) => daySummary(db, gate.user.profileId, dayId));
  return summary ? NextResponse.json({ summary }) : fail("找不到這一天", 404);
}

/** 學員修改課後感覺（1 至 5）、單次 RPE（0 或 4 至 10，級距 0.5）或訓練時長（1 至 600 分鐘）。 */
export async function PUT(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const dayId = str(body?.dayId, 100);
  const feeling = num(body?.feeling);
  const hasSrpe = body?.sessionRpe !== undefined && body?.sessionRpe !== null && body?.sessionRpe !== "";
  const hasMinutes = body?.sessionMinutes !== undefined && body?.sessionMinutes !== null && body?.sessionMinutes !== "";
  if (feeling !== null && (!Number.isInteger(feeling) || feeling < 1 || feeling > 5)) {
    return fail("感覺需是 1 至 5 的整數");
  }
  if (hasSrpe) {
    const err = validateSessionRpe(body?.sessionRpe);
    if (err) return fail(err);
  }
  if (hasMinutes) {
    const err = validateSessionMinutes(body?.sessionMinutes);
    if (err) return fail(err);
  }
  const srpe = hasSrpe ? Number(body?.sessionRpe) : null;
  const minutes = hasMinutes ? Math.round(Number(body?.sessionMinutes)) : null;
  if (feeling === null && srpe === null && minutes === null) return fail("沒有要存的內容");
  const ok = await mutateDb((db) => {
    const day = db.days.find((d) => d.id === dayId && d.studentId === gate.user.profileId);
    if (!day) return false;
    if (feeling !== null) day.feeling = feeling;
    if (srpe !== null) day.sessionRpe = srpe;
    if (minutes !== null) day.sessionMinutes = minutes;
    syncStudentWeeklyReport(db, gate.user.profileId, day.id, { allowTrigger: false });
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這一天", 404);
}
