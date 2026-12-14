import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED, VBT_ENABLED } from "@/lib/features";

/** 讀這支影片已存的槓速結果（每一下的速度）。學員看自己的，教練看自己學員的。 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  if (!VBT_ENABLED) return fail("槓速功能暫時關閉", 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { id } = await ctx.params;
  const found = await readDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    return v && canAccessStudent(db, user, v.studentId) ? { vbt: v.vbt ?? null } : null;
  });
  return found ? NextResponse.json(found) : fail("找不到影片", 404);
}

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** 存影片測槓速結果（只存數字，影片本身不動）。 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  if (!VBT_ENABLED) return fail("槓速功能暫時關閉", 403);
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  const { id } = await ctx.params;
  const body = (await jsonBody(req)) ?? {};
  const reps = Array.isArray(body.reps) ? body.reps.slice(0, 30) : [];
  if (!reps.length || !reps.every((r: Record<string, unknown>) => num(r?.mcv, 0, 5) && num(r?.peak, 0, 8) && num(r?.romM, 0, 2))) return fail("槓速資料格式錯誤");
  const plateCm = num(body.plateCm, 10, 60) ? (body.plateCm as number) : 45;
  const ok = await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v || !canAccessStudent(db, user, v.studentId)) return false;
    const clean = reps.map((r: Record<string, number>) => ({ mcv: r.mcv, peak: r.peak, romM: r.romM, ...(num(r.startT, 0, 3600) && num(r.endT, 0, 3600) ? { startT: r.startT, endT: r.endT } : {}) }));
    const best = Math.max(...clean.map((r: { mcv: number }) => r.mcv));
    const last = clean[clean.length - 1].mcv;
    v.vbt = { reps: clean, best, lossPct: clean.length >= 2 ? Math.round(((best - last) / best) * 100) : null, plateCm, analyzedAt: new Date().toISOString() };
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到影片", 404);
}
