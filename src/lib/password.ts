import { compareSync, hashSync } from "bcryptjs";

const BCRYPT_RE = /^\$2[aby]\$\d{2}\$.{53}$/;

export const isBcryptHash = (value: string) => BCRYPT_RE.test(value);
export const hashPassword = (plain: string) => hashSync(plain, 10);

/** 比對密碼；舊資料為明文時回傳 needsRehash 以便登入成功後改寫為雜湊。 */
export function verifyPassword(plain: string, stored: string): { ok: boolean; needsRehash: boolean } {
  if (isBcryptHash(stored)) return { ok: compareSync(plain, stored), needsRehash: false };
  return { ok: plain === stored, needsRehash: plain === stored };
}
