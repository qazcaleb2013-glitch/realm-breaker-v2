import { readSessionUser } from "@/lib/auth";
import { addVideoComment, canReadVideo } from "@/lib/coach/videos";
import type { VideoComment } from "@/lib/domain";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";

/** 影片留言。學生只看自己的，教練只看自己的學生。reviewedAt 不是留言。 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await readSessionUser();
  if (!user) return fail("未登入", 401);
  const comments = await viewDb((db) => {
    if (!canReadVideo(db, user, id)) return null;
    return db.setLogs.find((item) => item.id === id)?.video?.comments ?? [];
  });
  if (!comments) return fail("找不到影片", 404);
  return Response.json({ comments });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await readSessionUser();
  if (!user) return fail("未登入", 401);
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 500) return fail("留言請在 1 到 500 字");
  try {
    const saved = await updateDb((db) => {
      if (!canReadVideo(db, user, id)) throw new Error("找不到影片");
      const comment: VideoComment = {
        id: crypto.randomUUID(),
        authorId: user.id,
        authorName: user.name,
        role: user.role,
        text,
        createdAt: new Date().toISOString(),
      };
      return { comments: addVideoComment(db, id, comment) };
    });
    return Response.json(saved);
  } catch (error) {
    return fail(messageOf(error), 404);
  }
}
