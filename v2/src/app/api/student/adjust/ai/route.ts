import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { dynamicPlan } from "@/lib/dynamic-adjust";
import { adviseWithAi } from "@/lib/dynamic-adjust-ai";

export const maxDuration = 60;

/** 學員端今日動態調整的 AI 說明（唯讀，與規則卡分開載入，避免慢模型拖慢建議卡）。 */
export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const plan = await readDb((db) => dynamicPlan(db, sid, todayTaipei()));
  const ai = plan ? await adviseWithAi(sid, plan) : null;
  return NextResponse.json({ ai }, { headers: { "cache-control": "no-store" } });
}
