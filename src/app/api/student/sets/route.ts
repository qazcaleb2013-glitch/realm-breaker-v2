import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { setFieldError } from "@/lib/set-input";
import { duplicateSetDecision } from "@/lib/schedule-board";
import { buildStudentToday } from "@/lib/session-view";
import { writeBackPrescription } from "@/lib/sheet-sync";
import { updateDb } from "@/lib/store";
import { readInteger, readNumber } from "@/lib/validate";

function readCompletedAt(value: unknown): string {
  const now = Date.now();
  if (typeof value === "string") {
    const time = Date.parse(value);
    if (Number.isFinite(time) && time <= now + 5 * 60_000 && time >= now - 7 * 24 * 3600_000) {
      return new Date(time).toISOString();
    }
  }
  return new Date(now).toISOString();
}

function dayIdOf(request: Request): string | undefined {
  return new URL(request.url).searchParams.get("dayId") ?? undefined;
}

function todayFor(studentId: string, dayId?: string) {
  return (db: Parameters<typeof buildStudentToday>[0]) => {
    const view = buildStudentToday(db, studentId, dayId);
    return { ...view, notifications: [] as const };
  };
}

function readSetBody(body: Record<string, unknown>) {
  return {
    loadKg: readNumber(body.loadKg),
    reps: readInteger(body.reps),
    rpe: readNumber(body.rpe),
    isWorkingSet: body.isWorkingSet === true,
    note: typeof body.note === "string" ? body.note.trim() : "",
    qualityOk: body.qualityOk === true ? true : body.qualityOk === false ? false : null,
  };
}

export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");

  const prescriptionId =
    typeof body.prescriptionId === "string" ? body.prescriptionId : "";
  const setNo = readInteger(body.setNo);
  const fields = readSetBody(body);
  // 離線紀錄補傳時帶上實際完成時間；只接受過去 7 天內、不在未來的時間
  const completedAt = readCompletedAt(body.completedAt);

  if (!prescriptionId) return fail("找不到這個動作");

  try {
    const payload = await updateDb((db) => {
      const prescription = db.prescriptions.find(
        (item) => item.id === prescriptionId && item.studentId === studentId,
      );
      if (!prescription) throw new Error("找不到這個動作");
      const invalid = setFieldError({
        setNo,
        ...fields,
        requireQuality: prescription.scheme === "3mrs",
        checkSetNo: true,
      });
      if (invalid || setNo == null || fields.loadKg == null || fields.reps == null || fields.rpe == null) {
        throw new Error(invalid ?? "請把這一組填完");
      }
      const existing = db.setLogs.find((item) => item.prescriptionId === prescriptionId && item.setNo === setNo);
      const decision = duplicateSetDecision(
        existing ? { loadKg: existing.loadKg, reps: existing.reps, rpe: existing.rpe, isWorkingSet: existing.isWorkingSet } : null,
        { loadKg: fields.loadKg, reps: fields.reps, rpe: fields.rpe, isWorkingSet: fields.isWorkingSet },
      );
      // 同一組重送（網路重試）直接當成功，不重複寫入。
      if (decision === "same") return todayFor(studentId, dayIdOf(request))(db);
      if (decision === "conflict") throw new Error("這一組已經記錄過了");
      db.setLogs.push({
        id: crypto.randomUUID(),
        prescriptionId,
        studentId,
        setNo,
        isWorkingSet: fields.isWorkingSet,
        loadKg: fields.loadKg,
        reps: fields.reps,
        rpe: fields.rpe,
        qualityOk: prescription.scheme === "3mrs" ? fields.qualityOk : null,
        note: fields.note,
        completedAt,
      });
      return todayFor(studentId, dayIdOf(request))(db);
    });
    await writeBackPrescription(studentId, prescriptionId);
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}

export async function PATCH(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return fail("找不到這一組");
  const fields = readSetBody(body);

  try {
    let prescriptionId = "";
    const payload = await updateDb((db) => {
      const set = db.setLogs.find((item) => item.id === id && item.studentId === studentId);
      if (!set) throw new Error("找不到這一組");
      const prescription = db.prescriptions.find(
        (item) => item.id === set.prescriptionId && item.studentId === studentId,
      );
      if (!prescription) throw new Error("找不到這個動作");
      const invalid = setFieldError({
        ...fields,
        requireQuality: prescription.scheme === "3mrs",
        checkSetNo: false,
      });
      if (invalid || fields.loadKg == null || fields.reps == null || fields.rpe == null) {
        throw new Error(invalid ?? "請把這一組填完");
      }
      set.isWorkingSet = fields.isWorkingSet;
      set.loadKg = fields.loadKg;
      set.reps = fields.reps;
      set.rpe = fields.rpe;
      set.qualityOk = prescription.scheme === "3mrs" ? fields.qualityOk : null;
      set.note = fields.note;
      prescriptionId = set.prescriptionId;
      return todayFor(studentId, dayIdOf(request))(db);
    });
    if (prescriptionId) await writeBackPrescription(studentId, prescriptionId);
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}

export async function DELETE(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return fail("找不到這一組");

  try {
    let prescriptionId = "";
    const payload = await updateDb((db) => {
      const index = db.setLogs.findIndex(
        (item) => item.id === id && item.studentId === studentId,
      );
      if (index < 0) throw new Error("找不到這一組");
      prescriptionId = db.setLogs[index].prescriptionId;
      db.setLogs.splice(index, 1);
      return todayFor(studentId, dayIdOf(request))(db);
    });
    if (prescriptionId) await writeBackPrescription(studentId, prescriptionId);
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
