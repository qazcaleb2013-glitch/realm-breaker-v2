import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

/**
 * 學員標記這一天的狀態：
 * complete = 完成這天（沒做滿組數也算），skip = 這天沒練，reopen = 取消標記。
 * 標完成或沒練後，「目前」就會自動換到下一天（這週都處理完就換下一週）。
 */
export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const dayId = str(body.dayId, 100);
  const action = body.action;
  if (action !== "complete" && action !== "skip" && action !== "reopen") return fail("動作不正確");
  const ok = await mutateDb((db) => {
    const day = db.days.find((d) => d.id === dayId && d.studentId === gate.user.profileId);
    if (!day) return false;
    day.completedAt = action === "complete" ? new Date().toISOString() : null;
    day.skipped = action === "skip";
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這一天", 404);
}
