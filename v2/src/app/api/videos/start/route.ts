import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { mutateDb, newId, readDb, storageMode } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { startResumableUpload } from "@/lib/google-drive";
import { fail, jsonBody, str } from "@/lib/http";
import { canAccessStudent, videoAllowedFor, videoRejectReason } from "@/lib/videos";
import type { Video } from "@/lib/types";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/**
 * 開始上傳影片：建立紀錄，回傳上傳網址。
 * 雲端硬碟模式下，手機直接把檔案傳到 Google；本機開發則傳到 /api/videos/[id]/local。
 */
export async function POST(req: Request) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const body = (await jsonBody(req)) ?? {};
  const reason = videoRejectReason(body.mime, body.size);
  if (reason) return fail(reason);
  if (storageMode() !== "drive" && process.env.NODE_ENV === "production") {
    return fail("還沒連接雲端硬碟，影片沒有地方存。請教練先到「學員」頁按「連接雲端硬碟」。");
  }

  const studentId = user.role === "student" ? user.profileId : str(body.studentId, 100);
  const prescriptionId = str(body.prescriptionId, 100) || null;
  const info = await readDb((db) => {
    if (!canAccessStudent(db, user, studentId)) return null;
    if (user.role === "student" && !prescriptionId) return null;
    if (!prescriptionId) return { exercise: str(body.exercise, 60), date: isDateKey(body.date) ? body.date : todayTaipei() };
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.studentId === studentId);
    const day = rx && db.days.find((d) => d.id === rx.dayId);
    if (rx && user.role === "student" && !videoAllowedFor(db, studentId, rx)) return "輔助項不用上傳影片，請傳到教練的社群" as const;
    return rx && day ? { exercise: rx.exercise, date: day.date } : null;
  });
  if (typeof info === "string") return fail(info);
  if (!info) return fail("找不到這位學員或這個動作", 404);
  if (!info.exercise) return fail("請填動作名稱");

  const video: Video = {
    id: newId("vid"), studentId, prescriptionId, exercise: info.exercise, date: info.date,
    mime: body.mime as string, size: body.size as number, note: str(body.note, 300), topSet: body.topSet !== false,
    setNo: Number.isInteger(body.setNo) && (body.setNo as number) >= 1 && (body.setNo as number) <= 99 ? (body.setNo as number) : null,
    uploadedBy: user.role, createdAt: new Date().toISOString(), status: "uploading", driveFileId: null,
  };

  let uploadUrl: string;
  try {
    uploadUrl = storageMode() === "drive"
      ? await startResumableUpload({
          name: `${video.date} ${video.exercise} ${video.id}`, mime: video.mime, size: video.size,
          origin: req.headers.get("origin") ?? appOrigin(req), videoId: video.id,
        })
      : `/api/videos/${video.id}/local`;
  } catch (e) {
    return fail(e instanceof Error ? e.message : "無法建立上傳", 502);
  }
  await mutateDb((db) => { db.videos.push(video); });
  return NextResponse.json({ id: video.id, uploadUrl, mode: storageMode() });
}
