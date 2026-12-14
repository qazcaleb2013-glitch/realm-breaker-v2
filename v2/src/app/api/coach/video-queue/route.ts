import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { coachVideoQueue } from "@/lib/video-review";
import { fail } from "@/lib/http";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 教練：還沒回饋的學員影片（最近 14 天，最舊在前）。 */
export async function GET() {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const now = new Date();
  const items = await readDb((db) => coachVideoQueue(db, coachId, now));
  const oldestDays = items.length ? Math.floor((now.getTime() - Date.parse(items[0].createdAt)) / 86400e3) : 0;
  return NextResponse.json({ items, oldestDays });
}
