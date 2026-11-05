import { requireCoach } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday, findAdjustment } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const key = typeof body?.key === "string" ? body.key : "";
  if (body?.action !== "approve" || !key) return fail("格式不正確");

  try {
    const payload = await updateDb((db) => {
      const student = db.students.find((item) => item.coachId === coachId);
      if (!student) throw new Error("找不到學員");
      const current = buildStudentToday(db, student.id);
      const found = findAdjustment(current, key);
      if (!found || found.adjustment.scope !== "next_session") {
        throw new Error("找不到可覆核的下一堂草稿");
      }
      const now = new Date().toISOString();
      const decision = db.decisions.find((item) => item.key === key);
      if (decision) {
        decision.status = "coach_approved";
        decision.updatedAt = now;
      } else {
        db.decisions.push({
          id: crypto.randomUUID(),
          key,
          studentId: student.id,
          prescriptionId: found.lift.prescription.id,
          status: "coach_approved",
          coachNotifiedAt: null,
          updatedAt: now,
        });
      }
      return buildStudentToday(db, student.id);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
