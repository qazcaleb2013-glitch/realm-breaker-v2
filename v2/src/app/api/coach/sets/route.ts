import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, num, str } from "@/lib/http";
import { validatePrescriptionLoadKg, validateRpe } from "@/lib/input-validation";
import { insertSetAt, readInsertAt } from "@/lib/set-insert";
import { syncAdjustments } from "@/lib/service";
import { trainingPr, type PrEvent } from "@/lib/pr";
import { syncStudentWeeklyReport } from "@/lib/student-weekly-report";
import type { Adjustment, Prescription, SetLog } from "@/lib/types";

/**
 * C5：教練修改／刪除自己學員已記錄的一組。
 * 學生端 /api/student/sets 只接受 student 角色，教練呼叫會回 403，
 * 所以這裡另開教練路由：requireRole("coach")＋該組學員的 coachId 必須是本人。
 * 驗證規則與學生端同一套（輔助項重量可為 0、主項 >0 且 ≤700、次數 1–100、RPE 1–10／0.5、RIR 0–10）。
 * 修改後寫入 coachModifiedAt 作為「教練修改」持久化註記。
 */

function readEffort(rx: Prescription, body: Record<string, unknown> | null): { error: string } | { rpe: number; rir: number | null; mrs: boolean | null } {
  const effort = rx.effort ?? "rpe";
  if (effort === "rir") {
    const v = num(body?.rir);
    if (v === null || !Number.isInteger(v) || v < 0 || v > 10) return { error: "RIR 需是 0 至 10 的整數" };
    return { rpe: 10 - v, rir: v, mrs: null };
  }
  if (effort === "mrs") {
    if (typeof body?.mrs !== "boolean") return { error: "請選有沒有做到技術力竭" };
    return { rpe: body.mrs ? 10 : 0, rir: null, mrs: body.mrs };
  }
  const v = num(body?.rpe);
  if (v === null) return { error: "請填 RPE" };
  const rpeErr = validateRpe(v);
  if (rpeErr) return { error: rpeErr };
  return { rpe: v, rir: null, mrs: null };
}

/** 0 kg 是否可記等找到 prescription 才判斷：輔助項可為 0，主項必須 >0。 */
function readLoadReps(body: Record<string, unknown> | null): { error: string } | { loadKg: number; reps: number } {
  const loadKg = num(body?.loadKg);
  const reps = num(body?.reps);
  if (loadKg === null || reps === null) return { error: "請填重量與次數" };
  if (loadKg < 0 || loadKg > 700) return { error: "重量需在 0 至 700 kg" };
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return { error: "次數需是 1 至 100 的整數" };
  return { loadKg, reps };
}

function recordPr(db: Parameters<typeof trainingPr>[0], set: SetLog, rx: Prescription): PrEvent | null {
  const hit = trainingPr(db, set, rx);
  db.prs = (db.prs ?? []).filter((p) => p.setId !== set.id);
  if (!hit) return null;
  const ev: PrEvent = { id: newId("pr"), at: new Date().toISOString(), ...hit };
  db.prs.push(ev);
  return ev;
}

/** 教練補登一組：指定插入位置，後面組號自動遞補。只能補自己學員的動作。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const body = await jsonBody(req);
  const prescriptionId = str(body?.prescriptionId, 100);
  const lr = readLoadReps(body);
  if ("error" in lr) return fail(lr.error);
  const insertAt = readInsertAt(body);
  if (insertAt === null) return fail("請指定補登位置（第幾組）");

  const result = await mutateDb((db): { error: string } | { set: SetLog; adjustments: Adjustment[]; pr?: PrEvent | null } | null => {
    const rx = db.prescriptions.find((p) => p.id === prescriptionId);
    const student = rx && db.students.find((x) => x.id === rx.studentId && x.coachId === coachId);
    if (!rx || !student) return null;
    const loadError = validatePrescriptionLoadKg(lr.loadKg, rx.isMain);
    if (loadError) return { error: loadError };
    const eff = readEffort(rx, body);
    if ("error" in eff) return eff;
    const set: SetLog = {
      id: newId("set"), prescriptionId: rx.id, studentId: rx.studentId,
      setNo: insertAt, isWorking: body?.isWorking !== false, isTest: body?.isTest === true,
      loadKg: lr.loadKg, reps: lr.reps, rpe: eff.rpe, rir: eff.rir, mrs: eff.mrs,
      note: str(body?.note, 500), at: new Date().toISOString(),
      coachModifiedAt: new Date().toISOString(),
    };
    const err = insertSetAt(db, set, insertAt);
    if (err) return { error: err };
    const adjustments = syncAdjustments(db, rx);
    const pr = recordPr(db, set, rx);
    syncStudentWeeklyReport(db, rx.studentId, rx.dayId, { allowTrigger: false });
    return { set, adjustments, pr };
  });
  if (!result) return fail("找不到這個動作", 404);
  if ("error" in result) return fail(result.error);
  return NextResponse.json(result);
}

export async function PATCH(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const body = await jsonBody(req);
  const id = str(body?.id, 100);
  const lr = readLoadReps(body);
  if ("error" in lr) return fail(lr.error);

  const result = await mutateDb((db): { error: string } | { set: SetLog; adjustments: Adjustment[]; pr?: PrEvent | null } | null => {
    const set = db.sets.find((s) => s.id === id);
    const rx = set && db.prescriptions.find((p) => p.id === set.prescriptionId);
    const student = set && db.students.find((x) => x.id === set.studentId && x.coachId === coachId);
    if (!set || !rx || !student) return null;
    const loadError = validatePrescriptionLoadKg(lr.loadKg, rx.isMain);
    if (loadError) return { error: loadError };
    const eff = readEffort(rx, body);
    if ("error" in eff) return eff;
    set.loadKg = lr.loadKg; set.reps = lr.reps;
    set.rpe = eff.rpe; set.rir = eff.rir; set.mrs = eff.mrs;
    if (typeof body?.isWorking === "boolean") set.isWorking = body.isWorking;
    if (set.isWorking && typeof body?.isTest === "boolean") set.isTest = body.isTest;
    set.coachModifiedAt = new Date().toISOString();
    const adjustments = syncAdjustments(db, rx);
    const pr = recordPr(db, set, rx);
    syncStudentWeeklyReport(db, rx.studentId, rx.dayId, { allowTrigger: false });
    return { set, adjustments, pr };
  });
  if (!result) return fail("找不到這一組", 404);
  if ("error" in result) return fail(result.error);
  return NextResponse.json(result);
}

export async function DELETE(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const result = await mutateDb((db) => {
    const set = db.sets.find((s) => s.id === id);
    const student = set && db.students.find((x) => x.id === set.studentId && x.coachId === coachId);
    if (!set || !student) return null;
    db.sets = db.sets.filter((s) => s.id !== id);
    db.prs = (db.prs ?? []).filter((p) => p.setId !== id);
    const rx = db.prescriptions.find((p) => p.id === set.prescriptionId);
    const adjustments = rx ? syncAdjustments(db, rx) : [];
    if (rx) syncStudentWeeklyReport(db, set.studentId, rx.dayId, { allowTrigger: false });
    return { adjustments };
  });
  return result ? NextResponse.json(result) : fail("找不到這一組", 404);
}
