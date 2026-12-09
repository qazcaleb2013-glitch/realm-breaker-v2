import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { requireRole, secret } from "@/lib/auth";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { sealText } from "@/lib/secret-box";

/** 學員自己改密碼：要先輸入目前的密碼。改完教練端可以看到新密碼。 */
export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const current = typeof body.current === "string" ? body.current : "";
  const next = typeof body.next === "string" ? body.next : "";
  if (next.length < 6) return fail("新密碼至少 6 個字元");
  if (next.length > 100) return fail("新密碼太長");
  if (next === current) return fail("新密碼跟目前的一樣");
  const hash = bcrypt.hashSync(next, 10);
  const enc = sealText(next, secret());
  const result = await mutateDb((db) => {
    const user = db.users.find((u) => u.id === gate.user.id);
    if (!user) return "notfound" as const;
    if (!bcrypt.compareSync(current, user.passwordHash)) return "wrong" as const;
    user.passwordHash = hash; user.passwordEnc = enc;
    return "ok" as const;
  });
  if (result === "wrong") return fail("目前的密碼不對");
  if (result === "notfound") return fail("找不到帳號", 404);
  return NextResponse.json({ ok: true });
}
