import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const id = str(body?.studentId, 100), note = str(body?.note, 500);
  const rawTarget = body?.targetWeightKg;
  let target: number | null | undefined;
  if (rawTarget === null || rawTarget === "") target = null;
  else if (rawTarget !== undefined) {
    const n = Number(rawTarget);
    if (!Number.isFinite(n) || n < 20 || n > 400) return fail("目標體重需在 20 至 400 kg");
    target = Math.round(n * 10) / 10;
  }
  const ok = await mutateDb((db) => {
    const s = db.students.find((x) => x.id === id && x.coachId === gate.user.profileId);
    if (!s) return false;
    s.coachNote = note;
    if (target !== undefined) s.targetWeightKg = target;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到學員", 404);
}
