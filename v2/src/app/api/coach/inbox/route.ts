import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { coachInbox } from "@/lib/inbox";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const items = await readDb((db) => coachInbox(db, gate.user.profileId, todayTaipei()));
  return NextResponse.json({ items });
}

/** 標記處理完（之後不再出現）。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const key = str((await jsonBody(req))?.key, 200);
  if (!key) return fail("缺少項目");
  await mutateDb((db) => {
    const list = db.inboxDone ?? (db.inboxDone = []);
    if (!list.some((d) => d.coachId === gate.user.profileId && d.key === key)) list.push({ coachId: gate.user.profileId, key, at: new Date().toISOString() });
    if (list.length > 2000) list.splice(0, list.length - 2000);
  });
  return NextResponse.json({ ok: true });
}
