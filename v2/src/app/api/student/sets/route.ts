import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, num, str } from "@/lib/http";
import { syncAdjustments } from "@/lib/service";

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const prescriptionId = str(body?.prescriptionId, 100);
  const loadKg = num(body?.loadKg);
  const reps = num(body?.reps);
  const rpe = num(body?.rpe);
  if (!prescriptionId || loadKg === null || reps === null || rpe === null) return fail("請填重量、次數與 RPE");
  if (loadKg < 0 || loadKg > 700) return fail("重量需在 0–700 kg");
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return fail("次數需是 1–100 的整數");
  if (rpe < 1 || rpe > 10 || (rpe * 2) % 1 !== 0) return fail("RPE 需在 1–10，以 0.5 為單位");

  const result = await mutateDb((db) => {
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.studentId === sid);
    if (!rx) return null;
    const mine = db.sets.filter((s) => s.prescriptionId === rx.id);
    const set = {
      id: newId("set"), prescriptionId: rx.id, studentId: sid,
      setNo: mine.length ? Math.max(...mine.map((s) => s.setNo)) + 1 : 1,
      isWorking: body?.isWorking !== false, loadKg, reps, rpe, note: str(body?.note, 500),
      at: new Date().toISOString(),
    };
    db.sets.push(set);
    return { set, adjustments: syncAdjustments(db, rx) };
  });
  return result ? NextResponse.json(result) : fail("找不到這個動作", 404);
}

export async function DELETE(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const result = await mutateDb((db) => {
    const set = db.sets.find((s) => s.id === id && s.studentId === sid);
    if (!set) return null;
    db.sets = db.sets.filter((s) => s.id !== id);
    const rx = db.prescriptions.find((p) => p.id === set.prescriptionId);
    return { adjustments: rx ? syncAdjustments(db, rx) : [] };
  });
  return result ? NextResponse.json(result) : fail("找不到這一組", 404);
}
