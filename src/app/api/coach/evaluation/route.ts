import { requireCoach } from "@/lib/auth";
import { buildStudentEvaluation } from "@/lib/coach/evaluation";
import { todayInTaipei } from "@/lib/labels";
import { fail, messageOf } from "@/lib/request";
import { viewDb } from "@/lib/store";

/** 某位學員的完整數據評估。只讀。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const studentId = new URL(request.url).searchParams.get("studentId") ?? "";
  try {
    const payload = await viewDb((db) => {
      if (!db.students.some((student) => student.id === studentId && student.coachId === gate.id)) throw new Error("找不到學員");
      return buildStudentEvaluation(db, studentId, todayInTaipei());
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error), 404);
  }
}
