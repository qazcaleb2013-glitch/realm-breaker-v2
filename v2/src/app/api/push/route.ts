import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { validSubscription, vapidKeys } from "@/lib/push-server";

/** 推播公鑰（手機訂閱時要用）。 */
export async function GET() {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { publicKey } = await vapidKeys();
  return NextResponse.json({ publicKey });
}

/** 這支手機訂閱推播（同一個 endpoint 重送就覆蓋）。 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const sub = validSubscription((await jsonBody(req))?.subscription);
  if (!sub) return fail("訂閱資料不正確");
  await vapidKeys();
  await mutateDb((db) => {
    if (!db.push) return;
    db.push.subs = db.push.subs.filter((s) => s.endpoint !== sub.endpoint);
    db.push.subs.push({ ...sub, userId: user.id, createdAt: new Date().toISOString() });
    // 一個帳號最多保留 5 台裝置
    const mine = db.push.subs.filter((s) => s.userId === user.id);
    if (mine.length > 5) { const drop = new Set(mine.slice(0, mine.length - 5).map((s) => s.endpoint)); db.push.subs = db.push.subs.filter((s) => !drop.has(s.endpoint)); }
  });
  return NextResponse.json({ ok: true });
}

/** 取消這支手機的推播。 */
export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const endpoint = (await jsonBody(req))?.endpoint;
  await mutateDb((db) => { if (db.push) db.push.subs = db.push.subs.filter((s) => !(s.userId === user.id && s.endpoint === endpoint)); });
  return NextResponse.json({ ok: true });
}
