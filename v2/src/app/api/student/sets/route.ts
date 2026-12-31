import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, num, str } from "@/lib/http";
import { validatePrescriptionLoadKg } from "@/lib/input-validation";
import { insertSetAt, readInsertAt } from "@/lib/set-insert";
import { syncAdjustments } from "@/lib/service";
import { trainingPr, type PrEvent } from "@/lib/pr";
import { syncStudentWeeklyReport, type StudentWeeklyReportRecord } from "@/lib/student-weekly-report";
import { coachUserIdForStudent, notifyCoachWeeklyReport } from "@/lib/weekly-report-notify";
import type { Adjustment, Prescription, SetLog } from "@/lib/types";

/** 依這個動作的強度指標（RPE／RIR／MRS）檢查並取出要記的值。 */
function readEffort(rx: Prescription, body: Record<string, unknown> | null): { error: string } | { rpe: number; rir: number | null; mrs: boolean | null } {
  const effort = rx.effort ?? "rpe";
  if (effort === "rir") {
    const v = num(body?.rir);
    if (v === null || !Number.isInteger(v) || v < 0 || v > 10) return { error: "RIR 需是 0–10 的整數" };
    return { rpe: 10 - v, rir: v, mrs: null };
  }
  if (effort === "mrs") {
    if (typeof body?.mrs !== "boolean") return { error: "請選有沒有做到技術力竭" };
    return { rpe: body.mrs ? 10 : 0, rir: null, mrs: body.mrs };
  }
  const v = num(body?.rpe);
  if (v === null) return { error: "請填 RPE" };
  if (v < 1 || v > 10 || (v * 2) % 1 !== 0) return { error: "RPE 需在 1–10，以 0.5 為單位" };
  return { rpe: v, rir: null, mrs: null };
}

/**
 * 先讀重量／次數的基本格式；0 kg 是否可記要等找到 prescription 才知道：
 * 輔助項（非主項）自體重無負重可記 0，主項必須 >0（見 validatePrescriptionLoadKg）。
 * 缺欄位（null）一律擋下，不會把空白記成 0。
 */
function readLoadReps(body: Record<string, unknown> | null): { error: string } | { loadKg: number; reps: number } {
  const loadKg = num(body?.loadKg);
  const reps = num(body?.reps);
  if (loadKg === null || reps === null) return { error: "請填重量與次數" };
  if (loadKg < 0 || loadKg > 700) return { error: "重量需在 0–700 kg" };
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return { error: "次數需是 1–100 的整數" };
  return { loadKg, reps };
}

/** 有新紀錄就存起來（同一組只存一次；改小了就撤掉）。 */
function recordPr(db: Parameters<typeof trainingPr>[0], set: SetLog, rx: Prescription): PrEvent | null {
  const hit = trainingPr(db, set, rx);
  db.prs = (db.prs ?? []).filter((p) => p.setId !== set.id);
  if (!hit) return null;
  const ev: PrEvent = { id: newId("pr"), at: new Date().toISOString(), ...hit };
  db.prs.push(ev);
  return ev;
}

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const prescriptionId = str(body?.prescriptionId, 100);
  if (!prescriptionId) return fail("請填重量與次數");
  const lr = readLoadReps(body);
  if ("error" in lr) return fail(lr.error);
  // 手機端離線補送時，同一組可能送兩次：用 clientId 去重
  const clientId = str(body?.clientId, 64);

  type Result =
    | { error: string }
    | {
        set: SetLog;
        adjustments: Adjustment[];
        pr?: PrEvent | null;
        duplicate?: true;
        reportTriggered?: boolean;
        reportRecord?: StudentWeeklyReportRecord | null;
        coachUserId?: string | null;
      }
    | null;
  const result = await mutateDb((db): Result => {
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.studentId === sid);
    if (!rx) return null;
    const loadError = validatePrescriptionLoadKg(lr.loadKg, rx.isMain);
    if (loadError) return { error: loadError };
    if (clientId) {
      const dup = db.sets.find((s) => s.studentId === sid && s.clientId === clientId);
      if (dup) return { set: dup, adjustments: [], duplicate: true };
    }
    const eff = readEffort(rx, body);
    if ("error" in eff) return eff;
    const mine = db.sets.filter((s) => s.prescriptionId === rx.id);
    const insertAt = readInsertAt(body);
    const set: SetLog = {
      id: newId("set"), prescriptionId: rx.id, studentId: sid,
      setNo: insertAt ?? (mine.length ? Math.max(...mine.map((s) => s.setNo)) + 1 : 1),
      isWorking: body?.isWorking !== false, isTest: body?.isTest === true, loadKg: lr.loadKg, reps: lr.reps,
      rpe: eff.rpe, rir: eff.rir, mrs: eff.mrs, note: str(body?.note, 500),
      at: new Date().toISOString(),
      // 替代動作：記下實際做的動作名稱（之後就算替代設定被取消，這組紀錄仍保留）
      ...(str(body?.substitute, 40) ? { substitute: str(body?.substitute, 40) } : {}),
      ...(clientId ? { clientId } : {}),
      // RPE 是學員自己點的，還是沿用預設（同上一組、回拉組照課表、沒動過）。只有自己點的才拿來學個人 RPE 表。
      ...((rx.effort ?? "rpe") === "rpe" && (body?.rpeSource === "default" || body?.rpeSource === "picked") ? { rpeSource: body.rpeSource as "default" | "picked" } : {}),
    };
    if (insertAt !== null) {
      const err = insertSetAt(db, set, insertAt);
      if (err) return { error: err };
    } else db.sets.push(set);
    const adjustments = syncAdjustments(db, rx);
    const pr = recordPr(db, set, rx);
    const synced = syncStudentWeeklyReport(db, sid, rx.dayId);
    const coachUserId = synced.triggered ? coachUserIdForStudent(db, sid) : null;
    return {
      set,
      adjustments,
      pr,
      reportTriggered: synced.triggered,
      reportRecord: synced.record,
      coachUserId,
    };
  }, {
    // 找不到動作、資料有誤、重送的重複組：資料沒變，不用把整份 db.json 再寫一次
    skipWrite: (r) => !r || "error" in r || r.duplicate === true,
  });
  if (!result) return fail("找不到這個動作", 404);
  if ("error" in result) return fail(result.error);
  if (result.reportTriggered) notifyCoachWeeklyReport(req, result.coachUserId ?? null, result.reportRecord ?? null);
  return NextResponse.json({ set: result.set, adjustments: result.adjustments, ...(result.pr !== undefined ? { pr: result.pr } : {}) });
}

/** 修改已記錄的一組（重量、次數、強度、是否測試組、熱身／正式）。替代動作名稱不變。 */
export async function PATCH(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const id = str(body?.id, 100);
  const lr = readLoadReps(body);
  if ("error" in lr) return fail(lr.error);

  type Result =
    | { error: string }
    | {
        set: SetLog;
        adjustments: Adjustment[];
        pr?: PrEvent | null;
        duplicate?: true;
        reportTriggered?: boolean;
        reportRecord?: StudentWeeklyReportRecord | null;
        coachUserId?: string | null;
      }
    | null;
  const result = await mutateDb((db): Result => {
    const set = db.sets.find((s) => s.id === id && s.studentId === sid);
    const rx = set && db.prescriptions.find((p) => p.id === set.prescriptionId);
    if (!set || !rx) return null;
    const loadError = validatePrescriptionLoadKg(lr.loadKg, rx.isMain);
    if (loadError) return { error: loadError };
    const eff = readEffort(rx, body);
    if ("error" in eff) return eff;
    set.loadKg = lr.loadKg; set.reps = lr.reps;
    // 學員回頭改了 RPE，就是自己選的
    if ((rx.effort ?? "rpe") === "rpe" && eff.rpe !== set.rpe) set.rpeSource = "picked";
    set.rpe = eff.rpe; set.rir = eff.rir; set.mrs = eff.mrs;
    // S3：熱身／正式可以在修改時改（之前寫死不變）
    if (typeof body?.isWorking === "boolean") set.isWorking = body.isWorking;
    if (set.isWorking && typeof body?.isTest === "boolean") set.isTest = body.isTest;
    const adjustments = syncAdjustments(db, rx);
    const pr = recordPr(db, set, rx);
    const synced = syncStudentWeeklyReport(db, sid, rx.dayId);
    const coachUserId = synced.triggered ? coachUserIdForStudent(db, sid) : null;
    return {
      set,
      adjustments,
      pr,
      reportTriggered: synced.triggered,
      reportRecord: synced.record,
      coachUserId,
    };
  });
  if (!result) return fail("找不到這一組", 404);
  if ("error" in result) return fail(result.error);
  if ("reportTriggered" in result && result.reportTriggered) {
    notifyCoachWeeklyReport(req, (result.coachUserId as string | null) ?? null, (result.reportRecord as StudentWeeklyReportRecord | null) ?? null);
  }
  return NextResponse.json({ set: result.set, adjustments: result.adjustments, ...(result.pr !== undefined ? { pr: result.pr } : {}) });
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
    db.prs = (db.prs ?? []).filter((p) => p.setId !== id);
    const rx = db.prescriptions.find((p) => p.id === set.prescriptionId);
    const adjustments = rx ? syncAdjustments(db, rx) : [];
    if (rx) syncStudentWeeklyReport(db, sid, rx.dayId);
    return { adjustments };
  });
  return result ? NextResponse.json(result) : fail("找不到這一組", 404);
}
