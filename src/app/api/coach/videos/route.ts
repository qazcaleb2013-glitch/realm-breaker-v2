import { requireCoach } from "@/lib/auth";
import { listCoachVideos } from "@/lib/coach/videos";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const videos = await viewDb((db) => listCoachVideos(db, coachId));
  return Response.json({ videos });
}

export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const setId = typeof body.setId === "string" ? body.setId : "";
  if (!setId) return fail("找不到影片");
  try {
    const saved = await updateDb((db) => {
      const set = db.setLogs.find((item) => item.id === setId && item.video);
      const student = set ? db.students.find((item) => item.id === set.studentId) : undefined;
      if (!set?.video || !student || student.coachId !== coachId) throw new Error("找不到影片");
      set.video.reviewedAt = new Date().toISOString();
      return { setId, reviewedAt: set.video.reviewedAt };
    });
    return Response.json(saved);
  } catch (error) {
    return fail(messageOf(error));
  }
}
