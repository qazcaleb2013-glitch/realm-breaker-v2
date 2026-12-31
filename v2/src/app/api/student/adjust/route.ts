import { NextResponse } from "next/server";
import { adjustView } from "@/lib/adjust-decision";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { adviseWithAi } from "@/lib/dynamic-adjust-ai";

/** 今天的動態調整建議與教練的決定。唯讀。 */
export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const view = await readDb((db) => adjustView(db, sid, todayTaipei()));
  const ai = view.plan ? await adviseWithAi(sid, view.plan) : null;
  return NextResponse.json({ ...view, ai }, { headers: { "cache-control": "no-store" } });
}
