import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { currentUser, readToken, SESSION_COOKIE } from "@/lib/auth";
import { mutateDb, readDb, storageMode } from "@/lib/db";
import { deleteFile, streamFile } from "@/lib/google-drive";
import { fail, jsonBody } from "@/lib/http";
import { canAccessStudent, downloadName, rangeResponse, readLocal } from "@/lib/videos";
import type { Video } from "@/lib/types";
import { contentDisposition } from "@/lib/google-drive";

// 播放一支影片，瀏覽器會連續發很多 Range 請求；每次都讀一次資料庫（雲端硬碟上的 JSON）會拖慢開頭。
// 同一個人、同一支影片的「有權限」結果在這台伺服器上記 2 分鐘，後續的片段請求直接串流。
const ACCESS_TTL_MS = 120_000;
const accessCache = new Map<string, { video: Video; exp: number }>();

/** 播放影片：學員看自己的，教練看自己學員的。支援 Range。 */
export async function GET(req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  const { id } = await ctx.params;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const uid = token ? readToken(token) : null;
  if (!uid) return new Response("請先登入", { status: 401 });
  const key = `${uid}|${id}`;
  let video: Video | null = null;
  const hit = accessCache.get(key);
  if (hit && hit.exp > Date.now()) video = hit.video;
  else {
    const user = await currentUser();
    if (!user) return new Response("請先登入", { status: 401 });
    video = await readDb((db) => {
      const v = db.videos.find((x) => x.id === id && x.status === "ready");
      return v && canAccessStudent(db, user, v.studentId) ? v : null;
    });
    if (video) {
      if (accessCache.size > 200) accessCache.clear();
      accessCache.set(key, { video, exp: Date.now() + ACCESS_TTL_MS });
    }
  }
  if (!video) return new Response("找不到影片", { status: 404 });
  const range = req.headers.get("range");
  const wantDownload = new URL(req.url).searchParams.get("download") === "1";
  const filename = wantDownload ? downloadName(video) : undefined;
  if (video.driveFileId) {
    try { return await streamFile(video.driveFileId, range, filename); }
    catch { return new Response("雲端硬碟讀取失敗", { status: 502 }); }
  }
  const bytes = readLocal(id);
  if (!bytes) return new Response("檔案不在這台機器上", { status: 404 });
  const res = rangeResponse(bytes, range, video.mime);
  if (filename) res.headers.set("content-disposition", contentDisposition(filename));
  return res;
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
  for (const k of accessCache.keys()) if (k.endsWith(`|${id}`)) accessCache.delete(k);
  if (removed.driveFileId && storageMode() === "drive") await deleteFile(removed.driveFileId);
  return NextResponse.json({ ok: true });
}

/** 改這支影片是不是 Top set（Top set 長期保存、會測槓速；其他的 2 個月後自動刪除）。上傳者本人或教練。 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/videos/[id]">) {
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
  for (const k of accessCache.keys()) if (k.endsWith(`|${id}`)) accessCache.delete(k);
  return NextResponse.json({ ok: true, topSet });
}
