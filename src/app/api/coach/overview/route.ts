import { requireCoach } from "@/lib/auth";
import { fail } from "@/lib/request";
import { buildStudentToday } from "@/lib/session-view";
import { viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const payload = await viewDb((db) => {
    const student = db.students.find((item) => item.coachId === coachId);
    if (!student) return null;
    return buildStudentToday(db, student.id);
  });
  if (!payload) return fail("找不到學員", 404);
  return Response.json(payload);
}
