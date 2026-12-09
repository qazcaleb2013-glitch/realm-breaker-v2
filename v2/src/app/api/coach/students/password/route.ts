import { NextResponse } from "next/server";
import { requireRole, secret } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { openText } from "@/lib/secret-box";

/** 教練查看自己學員的登入密碼（只有透過教練端新增、或學員自己改過密碼的帳號才有紀錄）。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const studentId = new URL(req.url).searchParams.get("studentId") ?? "";
  const found = await readDb((db) => {
    if (!db.students.some((s) => s.id === studentId && s.coachId === gate.user.profileId)) return null;
    return db.users.find((u) => u.role === "student" && u.profileId === studentId) ?? null;
  });
  if (!found) return fail("找不到學員", 404);
  const password = found.passwordEnc ? openText(found.passwordEnc, secret()) : null;
  return NextResponse.json({ password }, { headers: { "Cache-Control": "no-store" } });
}
