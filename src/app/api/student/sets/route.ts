import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday } from "@/lib/session-view";
import { writeBackPrescription } from "@/lib/sheet-sync";
import { updateDb } from "@/lib/store";
import { isHalfStepRpe, readInteger, readNumber } from "@/lib/validate";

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

function todayFor(studentId: string) {
  return (db: Parameters<typeof buildStudentToday>[0]) => {
    const view = buildStudentToday(db, studentId);
    return { ...view, notifications: [] as const };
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
  const loadKg = readNumber(body.loadKg);
  const reps = readInteger(body.reps);
  const rpe = readNumber(body.rpe);
  const isWorkingSet = body.isWorkingSet === true;
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const qualityOk =
    body.qualityOk === true ? true : body.qualityOk === false ? false : null;
  // 離線紀錄補傳時帶上實際完成時間；只接受過去 7 天內、不在未來的時間
  const completedAt = readCompletedAt(body.completedAt);

  if (!prescriptionId || setNo === null || setNo < 1 || setNo > 20) {
    return fail("組號不正確");
  }
  if (loadKg === null || loadKg <= 0 || loadKg > 500) return fail("請填寫重量");
  if (reps === null || reps < 0 || reps > 50) return fail("請填寫次數");
  if (rpe === null || !isHalfStepRpe(rpe)) return fail("RPE 請用 0.5 級距，範圍 1–10");
  if (note.length > 300) return fail("備註請少於 300 字");

  try {
    const payload = await updateDb((db) => {
      const prescription = db.prescriptions.find(
        (item) => item.id === prescriptionId && item.studentId === studentId,
      );
      if (!prescription) throw new Error("找不到這個動作");
      if (db.setLogs.some((item) => item.prescriptionId === prescriptionId && item.setNo === setNo)) {
        throw new Error("這一組已經記錄過了");
      }
      if (prescription.scheme === "3mrs" && qualityOk === null) {
        throw new Error("3mrs 請標記這一組的動作品質");
      }
      db.setLogs.push({
        id: crypto.randomUUID(),
        prescriptionId,
        studentId,
        setNo,
        isWorkingSet,
        loadKg,
        reps,
        rpe,
        qualityOk: prescription.scheme === "3mrs" ? qualityOk : null,
        note,
        completedAt,
      });
      return todayFor(studentId)(db);
    });
    await writeBackPrescription(studentId, prescriptionId);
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
      return todayFor(studentId)(db);
    });
    if (prescriptionId) await writeBackPrescription(studentId, prescriptionId);
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
