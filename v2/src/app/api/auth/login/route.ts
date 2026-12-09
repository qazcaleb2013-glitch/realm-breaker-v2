import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { setSession } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

// 沒有這個雜湊時，「帳號不存在」會比「密碼錯」快很多，洩漏帳號是否存在。
const DUMMY = bcrypt.hashSync("dummy-password", 10);

export async function POST(req: Request) {
  const body = await jsonBody(req);
  const email = str(body?.email, 200).toLowerCase();
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) return fail("請輸入 Email 與密碼");

  const user = await readDb((db) => db.users.find((u) => u.email === email) ?? null);
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY);
  if (!user || !ok) return fail("Email 或密碼不正確", 401);

  await setSession(user.id, body?.remember !== false);
  return NextResponse.json({ user: { name: user.name, role: user.role } });
}
