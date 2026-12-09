import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

/**
 * 學員在某個課表動作上設定替代動作（例如沒有器材時改做別的動作）。
 * 只影響學員自己的這個課表動作；原本的課表不會被改。
 */
export async function PUT(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const prescriptionId = str(body?.prescriptionId, 100);
  const exercise = str(body?.exercise, 40);
  if (!prescriptionId) return fail("缺少課表動作");
  if (!exercise) return fail("請輸入替代動作名稱");

  const result = await mutateDb((db) => {
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.studentId === sid);
    if (!rx) return null;
    db.substitutions = db.substitutions ?? [];
    const now = new Date().toISOString();
    const existing = db.substitutions.find((s) => s.prescriptionId === rx.id && s.studentId === sid);
    if (existing) {
      existing.exercise = exercise;
      existing.updatedAt = now;
      return { substitution: existing };
    }
    const substitution = { id: newId("sub"), studentId: sid, prescriptionId: rx.id, exercise, updatedAt: now };
    db.substitutions.push(substitution);
    return { substitution };
  });
  if (!result) return fail("找不到這個動作", 404);
  return NextResponse.json(result);
}

export async function DELETE(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const prescriptionId = new URL(req.url).searchParams.get("prescriptionId") ?? "";
  const removed = await mutateDb((db) => {
    const before = db.substitutions?.length ?? 0;
    db.substitutions = (db.substitutions ?? []).filter((s) => !(s.prescriptionId === prescriptionId && s.studentId === sid));
    return db.substitutions.length !== before;
  });
  return removed ? NextResponse.json({ ok: true }) : fail("沒有替代動作可以取消", 404);
}
