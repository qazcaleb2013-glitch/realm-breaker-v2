import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { driveDownloadUrl, drivePreviewUrl, isDriveFileId } from "@/lib/drive-embed";
import { shareAnyoneWithLink } from "@/lib/google-drive";
import { fail } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/**
 * 教練端嵌入播放資訊：回傳 Drive preview / 下載網址，播放流量由 Google 送，不經 Vercel。
 * 只有教練、且只能是自己學員的影片；學員端永遠拿不到 driveFileId 或這些網址
 * （學員只需要上傳，原檔在自己手機裡）。
 * 舊影片（上傳時還沒設分享權限）第一次開啟時在這裡補設。
 * 本機開發（沒有 Drive）回 previewUrl: null，前端退回本機串流播放。
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/videos/[id]/embed">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const { id } = await ctx.params;

  const video = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id && x.status === "ready");
    return v && canAccessStudent(db, gate.user, v.studentId) ? v : null;
  });
  if (!video) return fail("找不到影片", 404);

  if (storageMode() !== "drive" || !isDriveFileId(video.driveFileId)) {
    return NextResponse.json(
      { previewUrl: null, downloadUrl: null },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  if (!video.driveShared) {
    try {
      await shareAnyoneWithLink(video.driveFileId);
      await mutateDb((db) => {
        const v = db.videos.find((x) => x.id === id);
        if (v) v.driveShared = true;
      });
    } catch {
      return fail("雲端硬碟分享設定失敗，請稍後再試", 502);
    }
  }

  return NextResponse.json(
    { previewUrl: drivePreviewUrl(video.driveFileId), downloadUrl: driveDownloadUrl(video.driveFileId) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
