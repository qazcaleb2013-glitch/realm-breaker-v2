import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan } from "@/lib/plan";
import { buildWeekDraft } from "@/lib/week-draft";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

/** 預覽下週草稿：不寫入任何資料。不能做草稿（沒有上週課表、已有課表…）時回 available:false 與原因。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams;
  const sid = q.get("studentId") ?? "";
  const week = q.get("week") ?? "";
  if (!isDateKey(week)) return fail("缺少週起始日");
  const out = await readDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return null;
    const r = buildWeekDraft(db, sid, week, todayTaipei());
    if (!r.ok) return { available: false as const, reason: r.reason };
    const { days, ...rest } = r.draft;
    return { available: true as const, ...rest, dayCount: days.length };
  });
  return out ? NextResponse.json(out, noStore) : fail("找不到學員", 404);
}

/** 採用草稿：教練按了才寫進課表。伺服器重算一次，只接受「要取消哪些調整」，不接受用戶端送來的課表。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  if (!isDateKey(body.week)) return fail("缺少週起始日");
  const target = weekStart(body.week);
  const skip = Array.isArray(body.skip) ? body.skip.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
  const result = await mutateDb((db): { error?: string; status?: number; saved?: number; changes?: number } => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return { error: "找不到學員", status: 404 };
    const r = buildWeekDraft(db, sid, target, todayTaipei(), skip);
    if (!r.ok) return { error: r.reason, status: r.status };
    const errors = applyPlan(db, sid, target, r.draft.days, r.draft.weekNo);
    if (errors.length) return { error: errors.join("；"), status: 400 };
    return { saved: r.draft.days.length, changes: r.draft.changes.filter((c) => !skip.includes(c.id)).length };
  });
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, saved: result.saved, changes: result.changes });
}
