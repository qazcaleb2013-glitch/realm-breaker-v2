import { buildCoachBoard } from "@/lib/coach/dashboard";
import { requestedStudentId } from "@/lib/coach-overview";
import { requireCoach } from "@/lib/auth";
import { todayInTaipei } from "@/lib/labels";
import { fail, messageOf } from "@/lib/request";
import { viewDb } from "@/lib/store";

/** 教練列表與儀表板。只讀，不寫資料。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const studentId = requestedStudentId(request, null);
  try {
    const payload = await viewDb((db) => buildCoachBoard(db, gate.id, todayInTaipei(), studentId));
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}
