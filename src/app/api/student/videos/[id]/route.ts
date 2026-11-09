import { readSessionUser } from "@/lib/auth";
import { readLocalVideo, videoByteResponse } from "@/lib/video-store";
import { viewDb } from "@/lib/store";

/** 學生看自己的影片，教練看自己學生的影片。 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await readSessionUser();
  if (!user) return new Response("未登入", { status: 401 });
  const allowed = await viewDb((db) => {
    const set = db.setLogs.find((item) => item.id === id && item.video);
    if (!set?.video) return null;
    if (user.role === "student" && user.studentId === set.studentId) return set.video;
    if (user.role === "coach") {
      const student = db.students.find((item) => item.id === set.studentId);
      if (student && student.coachId === user.coachId) return set.video;
    }
    return null;
  });
  if (!allowed) return new Response("找不到影片", { status: 404 });
  if (allowed.stored === "blob") return Response.redirect(allowed.url);
  const bytes = readLocalVideo(id);
  if (!bytes) return new Response("檔案不在這台機器", { status: 404 });
  return videoByteResponse(bytes, request.headers.get("range"), allowed.contentType);
}
