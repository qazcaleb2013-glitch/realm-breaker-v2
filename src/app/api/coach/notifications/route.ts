import { requireCoach } from "@/lib/auth";
import { coachOverview, requestedStudentId } from "@/lib/coach-overview";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const action = typeof body?.action === "string" ? body.action : "";
  const id = typeof body?.id === "string" ? body.id : "";
  let studentId = requestedStudentId(request, body);

  try {
    const payload = await updateDb((db) => {
      const now = new Date().toISOString();
      if (action === "read-all") {
        for (const item of db.notifications) {
          if (item.coachId !== coachId || item.readAt) continue;
          if (studentId && item.studentId !== studentId) continue;
          item.readAt = now;
        }
      } else if (action === "read") {
        const notice = db.notifications.find(
          (item) => item.id === id && item.coachId === coachId,
        );
        if (!notice) throw new Error("找不到通知");
        notice.readAt = now;
        if (!studentId) studentId = notice.studentId;
      } else {
        throw new Error("不支援的操作");
      }
      return coachOverview(db, coachId, studentId);
    });
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}
