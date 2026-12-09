import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { coachVideoQueue } from "@/lib/video-review";

/** 教練：還沒回饋的學員影片（最近 14 天，最舊在前）。 */
export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const now = new Date();
  const items = await readDb((db) => coachVideoQueue(db, coachId, now));
  const oldestDays = items.length ? Math.floor((now.getTime() - Date.parse(items[0].createdAt)) / 86400e3) : 0;
  return NextResponse.json({ items, oldestDays });
}
