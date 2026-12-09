import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

/** 學員寫今天的訓練筆記（一堂課一則，再存會覆蓋）。 */
export async function PUT(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const dayId = str(body.dayId, 100);
  const text = str(body.text, 2000);
  const ok = await mutateDb((db) => {
    const day = db.days.find((d) => d.id === dayId && d.studentId === gate.user.profileId);
    if (!day) return false;
    day.studentNote = text;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這堂課", 404);
}
