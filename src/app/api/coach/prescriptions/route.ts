import { requireCoach } from "@/lib/auth";
import { activeCoachStudents, coachOverview, requestedStudentId } from "@/lib/coach-overview";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";
import { isHalfStepRpe, readInteger, readNumber } from "@/lib/validate";

export async function PATCH(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  if (!body || typeof body.id !== "string") return fail("格式不正確");

  const defaultSets = readInteger(body.defaultSets);
  const reps = readInteger(body.reps);
  const maxExtraSets = readInteger(body.maxExtraSets);
  const loadRangeMinKg = readNumber(body.loadRangeMinKg);
  const loadRangeMaxKg = readNumber(body.loadRangeMaxKg);
  const targetRpe = readNumber(body.targetRpe);
  const plannedLoadKg = readNumber(body.plannedLoadKg);
  const previousRaw = body.previousLoadKg;
  const previousLoadKg =
    previousRaw === null || previousRaw === ""
      ? null
      : readNumber(previousRaw);
  const cue = typeof body.cue === "string" ? body.cue.trim() : "";

  if (defaultSets === null || defaultSets < 1 || defaultSets > 12) {
    return fail("預設組數請填 1–12");
  }
  if (reps === null || reps < 1 || reps > 30) return fail("次數請填 1–30");
  if (maxExtraSets === null || maxExtraSets < 0 || maxExtraSets > 3) {
    return fail("加組上限請填 0–3");
  }
  if (
    loadRangeMinKg === null ||
    loadRangeMaxKg === null ||
    loadRangeMinKg <= 0 ||
    loadRangeMaxKg < loadRangeMinKg
  ) {
    return fail("重量區間不正確");
  }
  if (targetRpe === null || !isHalfStepRpe(targetRpe)) {
    return fail("目標 RPE 請用 0.5 級距");
  }
  if (
    plannedLoadKg === null ||
    plannedLoadKg < loadRangeMinKg ||
    plannedLoadKg > loadRangeMaxKg
  ) {
    return fail("建議起手須在重量區間內");
  }
  if (body.volumeMode !== "anchored" && body.volumeMode !== "capacity") {
    return fail("請選組數模式");
  }
  if (previousLoadKg !== null && previousLoadKg <= 0) return fail("上次重量不正確");
  if (cue.length > 200) return fail("提示請少於 200 字");
  const studentId = requestedStudentId(request, body);

  try {
    const payload = await updateDb((db) => {
      const roster = activeCoachStudents(db, coachId);
      const student = studentId ? roster.find((item) => item.id === studentId) : roster[0];
      const prescription = db.prescriptions.find(
        (item) => item.id === body.id && item.studentId === student?.id,
      );
      if (!student || !prescription) throw new Error("找不到這個處方");
      Object.assign(prescription, {
        defaultSets,
        reps,
        maxExtraSets,
        loadRangeMinKg,
        loadRangeMaxKg,
        targetRpe,
        plannedLoadKg,
        previousLoadKg,
        volumeMode: body.volumeMode,
        cue,
      });
      return coachOverview(db, coachId, student.id);
    });
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}
