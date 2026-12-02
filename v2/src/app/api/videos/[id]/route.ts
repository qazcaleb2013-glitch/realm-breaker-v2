import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { deleteFile, streamFile } from "@/lib/google-drive";
import { fail } from "@/lib/http";
import { canAccessStudent, rangeResponse, readLocal } from "@/lib/videos";

/** 播放影片：學員看自己的，教練看自己學員的。支援 Range。 */
export async function GET(req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  const user = await currentUser();
  if (!user) return new Response("請先登入", { status: 401 });
  const { id } = await ctx.params;
  const video = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id && x.status === "ready");
    return v && canAccessStudent(db, user, v.studentId) ? v : null;
  });
  if (!video) return new Response("找不到影片", { status: 404 });
  const range = req.headers.get("range");
  if (video.driveFileId) {
    try { return await streamFile(video.driveFileId, range); }
    catch { return new Response("雲端硬碟讀取失敗", { status: 502 }); }
  }
  const bytes = readLocal(id);
  if (!bytes) return new Response("檔案不在這台機器上", { status: 404 });
  return rangeResponse(bytes, range, video.mime);
}

/** 刪除影片：上傳者本人或教練。 */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { id } = await ctx.params;
  const removed = await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v || !canAccessStudent(db, user, v.studentId)) return null;
    if (user.role === "student" && v.uploadedBy !== "student") return null;
    db.videos = db.videos.filter((x) => x.id !== id);
    return v;
  });
  if (!removed) return fail("找不到這支影片或沒有權限", 404);
  if (removed.driveFileId && storageMode() === "drive") await deleteFile(removed.driveFileId);
  return NextResponse.json({ ok: true });
}
