import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { assertOwnDay } from "@/lib/schedule-board";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

/** 這一堂的「今天狀況」。只寫備註。 */
export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const dayId = typeof body.dayId === "string" ? body.dayId : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!dayId) return fail("找不到這一堂");
  if (text.length > 500) return fail("備註請少於 500 字");

  try {
    const payload = await updateDb((db) => {
      const day = assertOwnDay(db.days.find((item) => item.id === dayId), studentId);
      day.studentNote = text;
      const view = buildStudentToday(db, studentId, day.id);
      return { ...view, notifications: [] as const };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
