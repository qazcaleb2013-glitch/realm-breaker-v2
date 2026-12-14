import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";
import { programLabel } from "@/lib/program";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 影片列表（新的在前）。教練帶 ?studentId=。 */
export async function GET(req: Request) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sid = user.role === "student" ? user.profileId : new URL(req.url).searchParams.get("studentId") ?? "";
  const videos = await readDb((db) => {
    if (!canAccessStudent(db, user, sid)) return null;
    return db.videos
      .filter((v) => v.studentId === sid && v.status === "ready")
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map((v) => ({ ...v, label: programLabel(db, sid, v.date) }));
  });
  return videos ? NextResponse.json({ videos }) : fail("找不到學員", 404);
}
