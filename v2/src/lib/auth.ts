import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import type { Role, User } from "@/lib/types";

const COOKIE = "sl2_session";
export const SESSION_COOKIE = COOKIE;
/** 勾「保持登入」：30 天；沒勾：12 小時，而且關掉瀏覽器就登出。 */
export const LONG_SESSION = 60 * 60 * 24 * 30;
export const SHORT_SESSION = 60 * 60 * 12;

export function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error("正式環境必須設定 SESSION_SECRET");
  }
  return "dev-only-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** 簽章任意字串（例如 OAuth state），驗證時用 verifySigned。 */
export function signValue(value: string): string {
  return `${value}.${sign(`v:${value}`)}`;
}

export function verifySigned(signed: string): string | null {
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = signed.slice(0, i);
  const expected = Buffer.from(sign(`v:${value}`));
  const given = Buffer.from(signed.slice(i + 1));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return value;
}

/** 簽章 cookie：userId.到期時間.簽章。偽造或過期都讀不出來。 */
export function makeToken(userId: string, now = Date.now(), maxAge = LONG_SESSION): string {
  const payload = `${userId}.${Math.floor(now / 1000) + maxAge}`;
  return `${payload}.${sign(payload)}`;
}

export function readToken(token: string, now = Date.now()): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  const expected = Buffer.from(sign(`${userId}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(exp) * 1000 > now)) return null;
  return userId;
}

export async function setSession(userId: string, remember = true) {
  (await cookies()).set(COOKIE, makeToken(userId, Date.now(), remember ? LONG_SESSION : SHORT_SESSION), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(remember ? { maxAge: LONG_SESSION } : {}),
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  const id = token ? readToken(token) : null;
  if (!id) return null;
  return readDb((db) => db.users.find((u) => u.id === id) ?? null);
}

type Gate =
  | { user: User; error: null }
  | { user: null; error: NextResponse };

export async function requireRole(role: Role): Promise<Gate> {
  const user = await currentUser();
  if (!user) return { user: null, error: NextResponse.json({ error: "請先登入" }, { status: 401 }) };
  if (user.role !== role) return { user: null, error: NextResponse.json({ error: "沒有權限" }, { status: 403 }) };
  return { user, error: null };
}
