import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { driveDownloadUrl, isDriveFileId } from "@/lib/drive-embed";
import { deleteFile, shareAnyoneWithLink, streamFile } from "@/lib/google-drive";
import { fail, jsonBody } from "@/lib/http";
import { canAccessStudent, downloadName, rangeResponse, readLocal } from "@/lib/videos";
import { contentDisposition } from "@/lib/google-drive";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/**
 * 影片原檔存取（教練專用）。一般播放走 Drive 嵌入（/api/videos/[id]/embed），流量不經 Vercel；
 * 這裡只剩兩個用途：
 * - ?download=1：授權後 redirect 到 Drive 下載連結，整支檔案不經 Vercel 代理。
 * - ?purpose=vbt：測槓速需要原檔逐幀分析，教練明確點分析時才串流（偶爾使用）。
 * 學員不需要在網站看影片（原檔在自己手機），一律 403，也拿不到 driveFileId。
 * 本機開發（沒有 Drive）時教練退回本機檔案串流，讓開發環境還能播。
 */
export async function GET(req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const user = await currentUser();
  if (!user) return new Response("請先登入", { status: 401 });
  if (user.role !== "coach") return new Response("學員不需要在網站看影片，原檔在你的手機裡", { status: 403 });
  const { id } = await ctx.params;
  const video = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id && x.status === "ready");
    return v && canAccessStudent(db, user, v.studentId) ? v : null;
  });
  if (!video) return new Response("找不到影片", { status: 404 });

  const params = new URL(req.url).searchParams;
  const wantDownload = params.get("download") === "1";
  const wantVbt = params.get("purpose") === "vbt";

  if (storageMode() === "drive" && isDriveFileId(video.driveFileId)) {
    if (wantDownload) {
      if (!video.driveShared) {
        try {
          await shareAnyoneWithLink(video.driveFileId);
          await mutateDb((db) => { const v = db.videos.find((x) => x.id === id); if (v) v.driveShared = true; });
        } catch { return new Response("雲端硬碟分享設定失敗，請稍後再試", { status: 502 }); }
      }
      return NextResponse.redirect(driveDownloadUrl(video.driveFileId), 302);
    }
    if (wantVbt) {
      try { return await streamFile(video.driveFileId, req.headers.get("range")); }
      catch { return new Response("雲端硬碟讀取失敗", { status: 502 }); }
    }
    return new Response("播放請用 Drive 嵌入播放器", { status: 400 });
  }

  // 本機開發：沒有 Drive，教練直接串流本機檔案（播放／下載／測槓速都走這條）。
  const bytes = readLocal(id);
  if (!bytes) return new Response("檔案不在這台機器上", { status: 404 });
  const res = rangeResponse(bytes, req.headers.get("range"), video.mime);
  if (wantDownload) res.headers.set("content-disposition", contentDisposition(downloadName(video)));
  return res;
}

/** 刪除影片：上傳者本人或教練。 */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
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

/** 改這支影片是不是 Top set（Top set 長期保存、會測槓速；其他的 2 個月後自動刪除）。上傳者本人或教練。 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { id } = await ctx.params;
  const body = (await jsonBody(req)) ?? {};
  if (typeof body.topSet !== "boolean") return fail("缺少 topSet");
  const topSet = body.topSet;
  const ok = await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v || !canAccessStudent(db, user, v.studentId)) return false;
    if (user.role === "student" && v.uploadedBy !== "student") return false;
    v.topSet = topSet;
    return true;
  });
  if (!ok) return fail("找不到這支影片或沒有權限", 404);
  return NextResponse.json({ ok: true, topSet });
}
