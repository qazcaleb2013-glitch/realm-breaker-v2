import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleWeekOf } from "@/lib/cycles";
import { copyWeekForward } from "@/lib/cycle-actions";
import { mutateDb } from "@/lib/db";
import { isDateKey, weekStart } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";

/**
 * 複製上一週：target 這一週是空的時，把上一週的課原樣複製過來。
 * 重量、組數、次數、RPE、強度區間全部維持，不替教練加重；
 * 要加多少，由教練在排課頁參考「建議區間」自己決定。
 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  if (!isDateKey(body.week)) return fail("缺少週起始日");
  const target = weekStart(body.week);

  const result = await mutateDb((db): { error?: string; status?: number; saved?: number } => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return { error: "找不到學員", status: 404 };
    const hit = cycleWeekOf(db.cycles, sid, target);
    if (!hit) return { error: "這一週不在任何訓練週期內", status: 400 };
    if (hit.weekNo === 1) return { error: "週期第 1 週沒有上一週可以複製，請直接排課或載入示範課表", status: 400 };
    return copyWeekForward(db, sid, target, hit.weekNo);
  });

  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, saved: result.saved });
}
