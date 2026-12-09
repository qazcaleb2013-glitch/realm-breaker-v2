import webpush from "web-push";
import { secret } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { openText, sealText } from "@/lib/secret-box";
import type { PushSub } from "@/lib/types";

/**
 * 伺服器推播（Web Push）。VAPID 金鑰第一次用到時產生，私鑰用 SESSION_SECRET 加密存在資料庫，
 * 不需要另外設定環境變數。
 */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const have = await readDb((db) => db.push ?? null);
  if (have) {
    const privateKey = openText(have.privateKeyEnc, secret());
    if (privateKey) return { publicKey: have.publicKey, privateKey };
  }
  const fresh = webpush.generateVAPIDKeys();
  return mutateDb((db) => {
    // 兩個請求同時產生時，以先存進去的為準
    const cur = db.push;
    const curPriv = cur ? openText(cur.privateKeyEnc, secret()) : null;
    if (cur && curPriv) return { publicKey: cur.publicKey, privateKey: curPriv };
    db.push = { publicKey: fresh.publicKey, privateKeyEnc: sealText(fresh.privateKey, secret()), subs: cur && curPriv ? cur.subs : [] };
    return fresh;
  });
}

export function validSubscription(x: unknown): Omit<PushSub, "userId" | "createdAt"> | null {
  const o = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!o || typeof o.endpoint !== "string" || !/^https:\/\//.test(o.endpoint) || o.endpoint.length > 1000) return null;
  if (typeof o.keys?.p256dh !== "string" || typeof o.keys?.auth !== "string") return null;
  return { endpoint: o.endpoint, keys: { p256dh: o.keys.p256dh, auth: o.keys.auth } };
}

export interface PushPayload { title: string; body: string; tag?: string; url?: string }

/** 推播給某個帳號的所有裝置。失效的訂閱（404／410）順手刪掉。回傳成功送出幾台。 */
export async function pushToUser(userId: string, payload: PushPayload, subject: string, ttlSec = 120): Promise<number> {
  const subs = await readDb((db) => (db.push?.subs ?? []).filter((s) => s.userId === userId));
  if (!subs.length) return 0;
  const { publicKey, privateKey } = await vapidKeys();
  const dead: string[] = [];
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), {
        TTL: ttlSec, urgency: "high", vapidDetails: { subject, publicKey, privateKey },
      });
      ok += 1;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(s.endpoint);
    }
  }));
  if (dead.length) await mutateDb((db) => { if (db.push) db.push.subs = db.push.subs.filter((s) => !dead.includes(s.endpoint)); });
  return ok;
}
