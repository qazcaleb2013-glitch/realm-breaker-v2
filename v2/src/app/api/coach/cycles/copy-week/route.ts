import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleWeekOf } from "@/lib/cycles";
import { mutateDb } from "@/lib/db";
import { addDays, isDateKey, weekStart } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan, type PlanDayInput, type PlanItemInput } from "@/lib/plan";
import { DEFAULT_PROGRESSION, progressLoad, progressSets, stepFor } from "@/lib/progression";
import type { Prescription } from "@/lib/types";

/**
 * 複製上一週並推進：target 這一週是空的時，把上一週的課照推進規則複製過來。
 * 重量以週期第 1 週的基準課表為起點（不會因為每週複製而越滾越歪）。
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
    const { cycle, weekNo } = hit;
    if (weekNo === 1) return { error: "第 1 週是基準，請直接排課或載入示範課表", status: 400 };
    const prog = cycle.progression ?? DEFAULT_PROGRESSION;

    const inWeek = (d: string, ws: string) => d >= ws && d <= addDays(ws, 6);
    const targetHasDays = db.days.some((d) => d.studentId === sid && inWeek(d.date, target));
    if (targetHasDays) return { error: "這一週已經有課表，不會覆蓋", status: 409 };

    const source = addDays(target, -7);
    const sourceDays = db.days.filter((d) => d.studentId === sid && inWeek(d.date, source)).sort((a, b) => a.date.localeCompare(b.date));
    if (sourceDays.length === 0) return { error: "上一週沒有課表可以複製", status: 400 };

    // 基準：週期第 1 週
    const baseDays = db.days.filter((d) => d.studentId === sid && inWeek(d.date, cycle.startWeek)).sort((a, b) => a.date.localeCompare(b.date));
    if (baseDays.length === 0) return { error: "請先排好週期第 1 週的基準課表", status: 400 };

    const rxOf = (dayId: string): Prescription[] => db.prescriptions.filter((p) => p.dayId === dayId).sort((a, b) => a.order - b.order);
    const days: PlanDayInput[] = sourceDays.map((sd, i) => {
      const base = baseDays[Math.min(i, baseDays.length - 1)];
      const baseRx = base ? rxOf(base.id) : [];
      const items: PlanItemInput[] = rxOf(sd.id).map((rx, j) => {
        const b = baseRx[Math.min(j, baseRx.length - 1)] ?? rx;
        const step = stepFor(rx.exercise, rx.isMain, prog);
        const planned = rx.isMain ? progressLoad(b.plannedKg, weekNo, step, prog) : rx.plannedKg;
        const delta = planned - b.plannedKg;
        const min = Math.max(0, Math.min(rx.loadMinKg + delta, planned));
        const max = Math.max(planned, rx.loadMaxKg + delta);
        return {
          exercise: rx.exercise, isMain: rx.isMain,
          sets: progressSets(b.sets, weekNo, rx.isMain, prog),
          reps: rx.reps, targetRpe: rx.targetRpe,
          loadMinKg: min, loadMaxKg: max, plannedKg: planned,
          volumeMode: rx.volumeMode, maxExtraSets: rx.maxExtraSets, note: rx.note,
        };
      });
      return { date: addDays(sd.date, 7), title: sd.title, isD2: sd.isD2, items };
    });

    const errors = applyPlan(db, sid, target, days, weekNo);
    if (errors.length) return { error: errors.join("；"), status: 400 };
    return { saved: days.length };
  });

  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, saved: result.saved });
}
