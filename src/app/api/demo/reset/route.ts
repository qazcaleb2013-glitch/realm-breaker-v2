import { readSessionUser } from "@/lib/auth";
import { fail } from "@/lib/request";
import { resetDb } from "@/lib/store";

export async function POST() {
  const user = await readSessionUser();
  if (!user) return fail("請先登入", 401);
  await resetDb();
  return Response.json({ ok: true });
}
