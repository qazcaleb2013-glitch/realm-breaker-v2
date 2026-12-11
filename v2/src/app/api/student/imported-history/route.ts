import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { historyCycleDays, historyIndex } from "@/lib/imported-history";

/** 學員：自己匯入的舊課表。沒帶 cycleId 列出歷史週期；帶了回傳那個週期的每堂課。 */
export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const cycleId = new URL(req.url).searchParams.get("cycleId");
  const data: { error?: string; cycles?: unknown; days?: unknown } = await readDb((db) => {
    if (!cycleId) return { cycles: historyIndex(db, sid) };
    const days = historyCycleDays(db, sid, cycleId);
    return days ? { days } : { error: "找不到這個歷史週期" };
  });
  return typeof data.error === "string" ? fail(data.error, 404) : NextResponse.json(data);
}
