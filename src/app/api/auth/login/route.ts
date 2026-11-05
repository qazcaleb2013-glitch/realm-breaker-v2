import { publicUser, setSessionCookie } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { fail, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";

export async function POST(request: Request) {
  const body = await readJson(request);
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) return fail("請輸入帳號和密碼");

  const found = await viewDb(
    (db) => db.users.find((item) => item.email === email) ?? null,
  );
  if (!found) return fail("帳號或密碼不正確", 401);
  const { ok, needsRehash } = verifyPassword(password, found.password);
  if (!ok) return fail("帳號或密碼不正確", 401);
  if (needsRehash) {
    const hashed = hashPassword(password);
    await updateDb((db) => {
      const u = db.users.find((item) => item.id === found.id);
      if (u && u.password === found.password) u.password = hashed;
    }).catch(() => undefined);
  }
  await setSessionCookie(found.id);
  return Response.json({ user: publicUser(found) });
}
