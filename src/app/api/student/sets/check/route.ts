import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { rpeLiftOf } from "@/lib/rpe-calibration";
import { defaultRpeProfile, resolveRpeProfile } from "@/lib/rpe-profile";
import { isRirKey, isSpeedKey, reviewTopSet } from "@/lib/schedule-board";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

/** 頂組確認。只寫速度、保留次數與選填實測速度，不改重量、次數、RPE（體感優先）。 */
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
  const rawVelocity = body.velocityMs;
  let velocityMs: number | null = null;
  if (rawVelocity !== undefined && rawVelocity !== null && rawVelocity !== "") {
    if (typeof rawVelocity !== "number" || !Number.isFinite(rawVelocity) || rawVelocity <= 0 || rawVelocity > 2) {
      return fail("實測速度要是 0–2 m/s");
    }
    velocityMs = Math.round(rawVelocity * 100) / 100;
  }

  try {
    const payload = await updateDb((db) => {
      const set = db.setLogs.find((item) => item.id === id && item.studentId === studentId);
      if (!set) throw new Error("找不到這一組");
      const prescription = db.prescriptions.find((item) => item.id === set.prescriptionId);
      const lift = prescription ? rpeLiftOf(prescription.exercise) : null;
      const student = db.students.find((item) => item.id === studentId);
      const profile = lift ? resolveRpeProfile(student?.rpeProfiles, lift) : defaultRpeProfile("squat");
      const review = reviewTopSet(set.rpe, speed, rir, profile, velocityMs);
      if (set.rpe !== review.rpe) throw new Error("確認不應改 RPE");
      set.topCheck = {
        speed: review.speed,
        rir: review.rir,
        consistent: review.consistent,
        message: review.message,
        verdict: review.verdict,
        velocityMs,
        checkedAt: new Date().toISOString(),
        ...(lift ? { lift } : {}),
      };
      const view = buildStudentToday(db, studentId, prescription?.dayId);
      return { ...view, notifications: [] as const };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
