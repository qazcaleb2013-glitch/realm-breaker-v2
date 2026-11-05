import { readSessionUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { fail, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

/** 登入中的使用者自己改密碼：需要輸入目前密碼。 */
export async function POST(request: Request) {
  const user = await readSessionUser();
  if (!user) return fail("請先登入", 401);
  const body = await readJson(request);
  const current = typeof body?.current === "string" ? body.current : "";
  const next = typeof body?.next === "string" ? body.next : "";
  if (!current || !next) return fail("請填寫目前密碼和新密碼");
  if (next.length < 8) return fail("新密碼至少需 8 個字元");
  if (next.length > 100) return fail("新密碼過長");
  if (next === current) return fail("新密碼不能和目前密碼一樣");
  if (!verifyPassword(current, user.password).ok) return fail("目前密碼不正確", 403);

  const hashed = hashPassword(next);
  const changed = await updateDb((db) => {
    const found = db.users.find((item) => item.id === user.id);
    // 確認期間沒有被別的請求改過
    if (!found || found.password !== user.password) return false;
    found.password = hashed;
    return true;
  });
  if (!changed) return fail("密碼已在其他地方變更，請重新登入後再試", 409);
  return Response.json({ ok: true });
}
