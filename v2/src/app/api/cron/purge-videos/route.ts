import { NextResponse } from "next/server";
import { mutateDb, storageMode } from "@/lib/db";
import { deleteFile } from "@/lib/google-drive";
import { expiredVideos } from "@/lib/video-retention";
import { VIDEO_ENABLED } from "@/lib/features";
import { resolveTopSet } from "@/lib/videos";
import { unlinkSync } from "node:fs";
import path from "node:path";

/**
 * 每天由 Vercel Cron 呼叫：刪除超過保留期的影片（雲端硬碟檔案與 App 紀錄）。
 * 只接受帶 CRON_SECRET 的請求，Vercel 會自動帶上。
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // 影片系統關閉期間不清除任何既有影片（資料與 Drive 檔案保留，重開後再依保留期處理）
  if (!VIDEO_ENABLED) return NextResponse.json({ disabled: true, deleted: 0, driveFilesRemoved: 0 });
  const expired = await mutateDb((db) => {
    // 舊影片沒有標記時，依它綁的動作判斷是不是 Top set；非 Top set 且超過 60 天才刪
    const resolved = db.videos.map((v) => ({ v, topSet: resolveTopSet(db, v), createdAt: v.createdAt }));
    const list = expiredVideos(resolved).map((r) => r.v);
    const ids = new Set(list.map((v) => v.id));
    db.videos = db.videos.filter((v) => !ids.has(v.id));
    return list;
  });
  let drive = 0;
  for (const v of expired) {
    if (v.driveFileId && storageMode() === "drive") { await deleteFile(v.driveFileId); drive++; }
    else {
      try { unlinkSync(path.join(process.cwd(), "data", "media", v.id)); } catch { /* 本機檔案已不在 */ }
    }
  }
  return NextResponse.json({ deleted: expired.length, driveFilesRemoved: drive });
}
