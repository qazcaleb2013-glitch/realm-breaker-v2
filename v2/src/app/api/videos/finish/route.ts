import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { fileMeta, shareAnyoneWithLink } from "@/lib/google-drive";
import { fail, jsonBody, str } from "@/lib/http";
import { canAccessStudent, readLocal } from "@/lib/videos";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 上傳完成：確認檔案真的在雲端硬碟（或本機），把影片標成可播放。 */
export async function POST(req: Request) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const body = (await jsonBody(req)) ?? {};
  const id = str(body.id, 100);
  const driveFileId = str(body.driveFileId, 200);

  const video = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    return v && canAccessStudent(db, user, v.studentId) ? v : null;
  });
  if (!video) return fail("找不到這支影片", 404);

  let size = video.size;
  if (storageMode() === "drive") {
    const meta = driveFileId ? await fileMeta(driveFileId) : null;
    if (!meta || meta.appProperties?.videoId !== id) return fail("雲端硬碟上找不到這支影片，請重新上傳", 400);
    size = Number(meta.size ?? size);
  } else {
    const bytes = readLocal(id);
    if (!bytes) return fail("檔案沒有上傳成功，請重新上傳", 400);
    size = bytes.length;
  }

  // 上傳完成就設好「知道連結可檢視」，教練端才能用 Drive 播放器嵌入（流量不經 Vercel）。
  // 設失敗不擋上傳：教練第一次開啟影片時 embed 端點會補設。
  let shared = false;
  if (storageMode() === "drive" && driveFileId) {
    try { await shareAnyoneWithLink(driveFileId); shared = true; } catch { /* 之後補設 */ }
  }

  await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v) return;
    v.status = "ready";
    v.size = size;
    v.driveFileId = storageMode() === "drive" ? driveFileId : null;
    if (shared) v.driveShared = true;
  });
  return NextResponse.json({ ok: true });
}
