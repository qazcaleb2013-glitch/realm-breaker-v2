import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { dynamicPlan } from "@/lib/dynamic-adjust";
import { adviseWithAi } from "@/lib/dynamic-adjust-ai";
import { fail } from "@/lib/http";

export const maxDuration = 60;

/** 教練端單一學員今日動態調整的 AI 說明（唯讀，只限自己的學員）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const studentId = new URL(req.url).searchParams.get("studentId")?.trim() ?? "";
  if (!studentId) return fail("缺少學員代號", 400);
  const today = todayTaipei();
  const found = await readDb((db) => {
    const own = db.students.some((s) => s.id === studentId && s.coachId === coachId);
    return own ? { plan: dynamicPlan(db, studentId, today) } : null;
  });
  if (!found) return fail("找不到學員", 404);
  const ai = found.plan ? await adviseWithAi(studentId, found.plan) : null;
  return NextResponse.json({ ai }, { headers: { "cache-control": "no-store" } });
}
