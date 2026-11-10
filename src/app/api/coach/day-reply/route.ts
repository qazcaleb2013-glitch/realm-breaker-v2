import { requireCoach } from "@/lib/auth";
import { listReplyDays } from "@/lib/coach/dashboard";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb, viewDb } from "@/lib/store";

/** 這位教練名下學生的每一堂，分頁。日期對得到就跳到那一頁。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId") ?? "";
  const page = Number(url.searchParams.get("page") ?? "0");
  const date = url.searchParams.get("date");
  try {
    const payload = await viewDb((db) => {
      const student = db.students.find((item) => item.id === studentId && item.coachId === gate.id);
      if (!student) throw new Error("找不到學員");
      return listReplyDays(db, studentId, { page: Number.isFinite(page) ? page : 0, date });
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error), 404);
  }
}

/** 教練回覆某一堂。學生之後在課表總結看得到。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const dayId = typeof body.dayId === "string" ? body.dayId : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!dayId) return fail("找不到這一堂");
  if (text.length > 500) return fail("回覆請少於 500 字");

  try {
    const payload = await updateDb((db) => {
      const day = db.days.find((item) => item.id === dayId);
      const student = day ? db.students.find((item) => item.id === day.studentId) : undefined;
      if (!day || !student || student.coachId !== coachId) throw new Error("找不到這一堂");
      day.coachReply = text;
      const view = buildStudentToday(db, student.id, day.id);
      return { dayId: day.id, studentNote: view.day.studentNote, coachReply: view.day.coachReply };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
