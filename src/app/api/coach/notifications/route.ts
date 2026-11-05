import { requireCoach } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb } from "@/lib/store";

export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const action = typeof body?.action === "string" ? body.action : "";
  const id = typeof body?.id === "string" ? body.id : "";

  try {
    const payload = await updateDb((db) => {
      const student = db.students.find((item) => item.coachId === coachId);
      if (!student) throw new Error("找不到學員");
      const now = new Date().toISOString();
      if (action === "read-all") {
        for (const item of db.notifications) {
          if (item.coachId === coachId && !item.readAt) item.readAt = now;
        }
      } else if (action === "read") {
        const notice = db.notifications.find(
          (item) => item.id === id && item.coachId === coachId,
        );
        if (!notice) throw new Error("找不到通知");
        notice.readAt = now;
      } else {
        throw new Error("不支援的操作");
      }
      return buildStudentToday(db, student.id);
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
