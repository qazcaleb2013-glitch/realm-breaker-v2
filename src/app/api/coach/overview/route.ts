import { requireCoach } from "@/lib/auth";
import { coachOverview, requestedStudentId } from "@/lib/coach-overview";
import { fail, messageOf } from "@/lib/request";
import { viewDb } from "@/lib/store";

export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const studentId = requestedStudentId(request, null);
  try {
    const payload = await viewDb((db) => coachOverview(db, coachId, studentId));
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}
