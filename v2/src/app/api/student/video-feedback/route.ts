import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { markFeedbackSeen, unseenFeedback } from "@/lib/video-review";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 學員：教練還沒看過的影片回饋。 */
export async function GET() {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const items = await readDb((db) => unseenFeedback(db, sid));
  return NextResponse.json({ items });
}

/** 學員按「知道了」。body: { ids: string[] } */
export async function POST(req: Request) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = (await jsonBody(req)) ?? {};
  const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, 50) : [];
  if (!ids.length) return fail("缺少 ids");
  const n = await mutateDb((db) => markFeedbackSeen(db, sid, ids, new Date().toISOString()));
  return NextResponse.json({ ok: true, marked: n });
}
