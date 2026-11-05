import { requireCoach } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { syncStudentFromSheet } from "@/lib/sheet-sync";
import { viewDb } from "@/lib/store";

/** 教練按「立即同步」：重新讀取學生的試算表課表。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const mine = await viewDb((db) => db.students.some((s) => s.id === studentId && s.coachId === coachId));
  if (!mine) return fail("找不到學員", 404);
  try {
    const result = await syncStudentFromSheet(studentId);
    return Response.json(result);
  } catch (error) {
    return fail(messageOf(error));
  }
}
