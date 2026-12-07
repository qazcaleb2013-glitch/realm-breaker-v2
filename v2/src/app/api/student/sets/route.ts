import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, num, str } from "@/lib/http";
import { syncAdjustments } from "@/lib/service";
import type { Adjustment, SetLog } from "@/lib/types";

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const prescriptionId = str(body?.prescriptionId, 100);
  const loadKg = num(body?.loadKg);
  const reps = num(body?.reps);
  if (!prescriptionId || loadKg === null || reps === null) return fail("請填重量與次數");
  if (loadKg < 0 || loadKg > 700) return fail("重量需在 0–700 kg");
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return fail("次數需是 1–100 的整數");

  const result = await mutateDb((db): { error: string } | { set: SetLog; adjustments: Adjustment[] } | null => {
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.studentId === sid);
    if (!rx) return null;
    // 依這個動作的強度指標決定要記什麼：RPE／RIR／MRS
    const effort = rx.effort ?? "rpe";
    let rpe: number, rir: number | null = null, mrs: boolean | null = null;
    if (effort === "rir") {
      const v = num(body?.rir);
      if (v === null || !Number.isInteger(v) || v < 0 || v > 10) return { error: "RIR 需是 0–10 的整數" };
      rir = v; rpe = 10 - v;
    } else if (effort === "mrs") {
      if (typeof body?.mrs !== "boolean") return { error: "請選有沒有做到技術力竭" };
      mrs = body.mrs; rpe = mrs ? 10 : 0;
    } else {
      const v = num(body?.rpe);
      if (v === null) return { error: "請填 RPE" };
      if (v < 1 || v > 10 || (v * 2) % 1 !== 0) return { error: "RPE 需在 1–10，以 0.5 為單位" };
      rpe = v;
    }
    const mine = db.sets.filter((s) => s.prescriptionId === rx.id);
    const set: SetLog = {
      id: newId("set"), prescriptionId: rx.id, studentId: sid,
      setNo: mine.length ? Math.max(...mine.map((s) => s.setNo)) + 1 : 1,
      isWorking: body?.isWorking !== false, isTest: body?.isTest === true, loadKg, reps, rpe, rir, mrs, note: str(body?.note, 500),
      at: new Date().toISOString(),
      // 替代動作：記下實際做的動作名稱（之後就算替代設定被取消，這組紀錄仍保留）
      ...(str(body?.substitute, 40) ? { substitute: str(body?.substitute, 40) } : {}),
    };
    db.sets.push(set);
    return { set, adjustments: syncAdjustments(db, rx) };
  });
  if (!result) return fail("找不到這個動作", 404);
  if ("error" in result) return fail(result.error);
  return NextResponse.json(result);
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
