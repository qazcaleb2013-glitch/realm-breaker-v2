import { requireCoach } from "@/lib/auth";
import type { MainLift } from "@/lib/domain";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentRpeSystem } from "@/lib/rpe-calibration";
import { RPE_LIFTS, validateRpeProfile } from "@/lib/rpe-profile";
import { updateDb, viewDb } from "@/lib/store";

/** 教練讀某位學員的個人 RPE 量表與校正建議。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const studentId = new URL(request.url).searchParams.get("studentId") ?? "";
  try {
    const payload = await viewDb((db) => {
      if (!db.students.some((student) => student.id === studentId && student.coachId === gate.id)) throw new Error("找不到學員");
      return buildStudentRpeSystem(db, studentId);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error), 404);
  }
}

/** 存一項的量表：{ studentId, lift, profile }；{ studentId, lift, reset: true } 改回預設。 */
export async function PUT(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const studentId = typeof body.studentId === "string" ? body.studentId : "";
  const lift = body.lift as MainLift;
  if (!RPE_LIFTS.includes(lift)) return fail("動作不正確");
  const checked = body.reset === true ? null : validateRpeProfile(lift, body.profile);
  if (checked && "error" in checked) return fail(checked.error);

  try {
    const payload = await updateDb((db) => {
      const student = db.students.find((item) => item.id === studentId && item.coachId === gate.id);
      if (!student) throw new Error("找不到學員");
      const profiles = { ...(student.rpeProfiles ?? {}) };
      if (checked) profiles[lift] = checked.value;
      else delete profiles[lift];
      student.rpeProfiles = profiles;
      return buildStudentRpeSystem(db, studentId);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
