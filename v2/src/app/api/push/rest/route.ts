import { after, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { pushToUser } from "@/lib/push-server";

/** 等待休息結束再推播，最長 5 分鐘（休息倒數最多 150 秒＋幾次 ＋30 秒）。 */
export const maxDuration = 300;
const MAX_WAIT_S = 285;

/**
 * 輔助項休息倒數開始時呼叫：時間到就推播「休息結束」到這個帳號的手機（螢幕關著也收得到）。
 * token 由手機決定（倒數結束的時間），同一帳號新的倒數會取代舊的；取消時帶同一個 token。
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const body = (await jsonBody(req)) ?? {};
  const secs = Number(body.secs);
  const token = str(body.token, 40);
  if (!token || !Number.isFinite(secs) || secs < 1 || secs > MAX_WAIT_S) return fail("倒數時間不正確");
  const has = await readDb((db) => (db.push?.subs ?? []).some((s) => s.userId === user.id));
  if (!has) return fail("這個帳號還沒開啟通知", 409);
  await mutateDb((db) => { if (db.push) db.push.rest = { ...(db.push.rest ?? {}), [user.id]: token }; });
  const origin = appOrigin(req);
  const subject = origin.startsWith("https://") ? origin : "mailto:noreply@example.com";
  after(async () => {
    await new Promise((r) => setTimeout(r, secs * 1000));
    const still = await readDb((db) => db.push?.rest?.[user.id] === token);
    if (!still) return; // 已取消或被新的倒數取代
    await mutateDb((db) => { if (db.push?.rest?.[user.id] === token) delete db.push.rest[user.id]; });
    await pushToUser(user.id, { title: "休息結束 ⏱", body: "開始下一組 💪", tag: "rest", url: "/student" }, subject);
  });
  return NextResponse.json({ ok: true });
}

/** 取消（關掉倒數、或人就在畫面前已經看到時間到）。 */
export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const token = str((await jsonBody(req))?.token, 40);
  await mutateDb((db) => { if (db.push?.rest?.[user.id] === token) delete db.push.rest[user.id]; });
  return NextResponse.json({ ok: true });
}
