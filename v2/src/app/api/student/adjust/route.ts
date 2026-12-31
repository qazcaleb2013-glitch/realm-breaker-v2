import { NextResponse } from "next/server";
import { adjustView } from "@/lib/adjust-decision";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { peekAdvice } from "@/lib/dynamic-adjust-ai";

/** 今天的動態調整建議與教練的決定（規則即時回傳，AI 說明由 /api/student/adjust/ai 另外載入）。唯讀。 */
export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const view = await readDb((db) => adjustView(db, sid, todayTaipei()));
  return NextResponse.json({ ...view, ...peekAdvice(sid, view.plan) }, { headers: { "cache-control": "no-store" } });
}
