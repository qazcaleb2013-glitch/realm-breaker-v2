import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const studentId = new URL(req.url).searchParams.get("studentId") ?? "";
  const rows = await readDb((db) => {
    if (!db.students.some((s) => s.id === studentId && s.coachId === gate.user.profileId)) return null;
    return db.adjustments.filter((a) => a.studentId === studentId).map((a) => {
      const rx = db.prescriptions.find((p) => p.id === a.prescriptionId);
      const day = db.days.find((d) => d.id === a.dayId);
      return { ...a, exercise: rx?.exercise ?? "", date: day?.date ?? "" };
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
  return rows ? NextResponse.json({ adjustments: rows }) : fail("找不到學員", 404);
}

/** 教練對一筆調整建議寫回覆（寫了就視為已處理）。 */
export async function PATCH(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const id = str(body?.id, 100), reply = str(body?.reply, 500);
  if (!reply) return fail("請輸入回覆");
  const ok = await mutateDb((db) => {
    const adj = db.adjustments.find((a) => a.id === id);
    if (!adj || !db.students.some((s) => s.id === adj.studentId && s.coachId === gate.user.profileId)) return false;
    adj.coachReply = reply;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這筆建議", 404);
}
