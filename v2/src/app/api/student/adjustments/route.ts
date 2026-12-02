import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { syncAdjustments } from "@/lib/service";

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const id = str(body?.id, 100);
  const status = body?.status;
  if (status !== "accepted" && status !== "rejected") return fail("狀態只能是接受或拒絕");

  const result = await mutateDb((db) => {
    const adj = db.adjustments.find((a) => a.id === id && a.studentId === sid);
    if (!adj) return null;
    adj.status = status;
    const rx = db.prescriptions.find((p) => p.id === adj.prescriptionId);
    // 接受「停掉剩餘組」會影響規則輸出，重新計算
    return { adjustments: rx ? syncAdjustments(db, rx) : [adj] };
  });
  return result ? NextResponse.json(result) : fail("找不到這筆建議", 404);
}
