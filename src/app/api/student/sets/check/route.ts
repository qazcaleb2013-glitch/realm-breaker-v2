import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { isRirKey, isSpeedKey, reviewTopSet } from "@/lib/schedule-board";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

/** 頂組確認。只寫速度和保留次數，不改重量、次數、RPE。 */
export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const id = typeof body.id === "string" ? body.id : "";
  const speed = typeof body.speed === "string" ? body.speed : "";
  const rir = typeof body.rir === "string" ? body.rir : "";
  if (!id || !isSpeedKey(speed) || !isRirKey(rir)) return fail("確認內容不正確");

  try {
    const payload = await updateDb((db) => {
      const set = db.setLogs.find((item) => item.id === id && item.studentId === studentId);
      if (!set) throw new Error("找不到這一組");
      const review = reviewTopSet(set.rpe, speed, rir);
      set.topCheck = { speed: review.speed, rir: review.rir, consistent: review.consistent, message: review.message };
      if (set.rpe !== review.rpe) throw new Error("確認不應改 RPE");
      const dayId = db.prescriptions.find((item) => item.id === set.prescriptionId)?.dayId;
      const view = buildStudentToday(db, studentId, dayId);
      return { ...view, notifications: [] as const };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
