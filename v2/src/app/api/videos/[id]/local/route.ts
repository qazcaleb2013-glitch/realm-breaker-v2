import { currentUser } from "@/lib/auth";
import { readDb, storageMode } from "@/lib/db";
import { fail } from "@/lib/http";
import { canAccessStudent, MAX_VIDEO_BYTES, saveLocal } from "@/lib/videos";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 只在沒有連接雲端硬碟的本機開發使用：接收整個影片檔。 */
export async function PUT(req: Request, ctx: RouteContext<"/api/videos/[id]/local">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  if (storageMode() === "drive" || process.env.NODE_ENV === "production") return fail("不支援", 404);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { id } = await ctx.params;
  const ok = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id && x.status === "uploading");
    return Boolean(v && canAccessStudent(db, user, v.studentId));
  });
  if (!ok) return fail("找不到這支影片", 404);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_VIDEO_BYTES) return fail("檔案大小不正確");
  saveLocal(id, bytes);
  return Response.json({ id });
}
