import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * 學員密碼的「可還原」備份，讓教練能在需要時看到。用 AES-256-GCM 加密，金鑰由 SESSION_SECRET 推導；
 * 資料庫（雲端硬碟上的 JSON）裡不會出現明文。真正登入驗證仍然用 bcrypt 雜湊。
 */
function key(secret: string): Buffer {
  return createHash("sha256").update(`pw-box:${secret}`).digest();
}

export function sealText(text: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function openText(sealed: string, secret: string): string | null {
  try {
    const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    if (!iv || !tag || !enc) return null;
    const d = createDecipheriv("aes-256-gcm", key(secret), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch { return null; }
}
