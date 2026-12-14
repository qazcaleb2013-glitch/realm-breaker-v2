import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { looseVideos, studentExecution } from "@/lib/execution";
import { fail } from "@/lib/http";
import { VIDEO_ENABLED } from "@/lib/features";

/** 學員課表執行情況（每天排了什麼、實際做了什麼）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const out = await readDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return null;
    const days = studentExecution(db, sid);
    // 影片系統關閉期間不回傳影片資料（既有資料保留，只是不顯示）
    if (!VIDEO_ENABLED) for (const d of days) for (const it of d.items) it.videos = [];
    return { days, otherVideos: VIDEO_ENABLED ? looseVideos(db, sid) : [] };
  });
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}
