import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { cycleWeekOf } from "@/lib/cycles";
import { mutateDb } from "@/lib/db";
import { addDays, isDateKey, weekStart } from "@/lib/dates";

const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan, type PlanDayInput } from "@/lib/plan";
import type { Prescription } from "@/lib/types";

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

    const inWeek = (d: string, ws: string) => d >= ws && d <= addDays(ws, 6);
    if (db.days.some((d) => d.studentId === sid && inWeek(d.date, target))) return { error: "這一週已經有課表，不會覆蓋", status: 409 };

    // 週期第 1 週：上一週屬於舊週期，找最近一週有課的（最多往前 8 週）當來源，方便直接把舊週期最後一週帶進新週期。
    let source = addDays(target, -7);
    if (hit.weekNo === 1) {
      for (let i = 0; i < 8 && !db.days.some((d) => d.studentId === sid && inWeek(d.date, source)); i++) source = addDays(source, -7);
    }
    const sourceDays = db.days.filter((d) => d.studentId === sid && inWeek(d.date, source)).sort((a, b) => a.date.localeCompare(b.date));
    if (sourceDays.length === 0) return { error: "上一週沒有課表可以複製", status: 400 };

    const rxOf = (dayId: string): Prescription[] => db.prescriptions.filter((p) => p.dayId === dayId).sort((a, b) => a.order - b.order);
    const days: PlanDayInput[] = sourceDays.map((sd) => ({
      date: addDays(sd.date, diffDays(source, target)), title: sd.title, isD2: sd.isD2,
      items: rxOf(sd.id).map((rx) => ({
        exercise: rx.exercise, isMain: rx.isMain, sets: rx.sets, reps: rx.reps, targetRpe: rx.targetRpe,
        effort: rx.effort ?? "rpe", ...(rx.targetRir !== undefined ? { targetRir: rx.targetRir } : {}),
        loadMinKg: rx.loadMinKg, loadMaxKg: rx.loadMaxKg, plannedKg: rx.plannedKg,
        volumeMode: rx.volumeMode, maxExtraSets: rx.maxExtraSets, note: rx.note,
        scheme: rx.scheme ?? "straight",
        warmup: rx.warmup ?? "",
        ...(rx.scheme === "topset" ? { topSetReps: rx.topSetReps, backoffPct: rx.backoffPct, backoffRpe: rx.backoffRpe ?? rx.targetRpe } : {}),
      })),
    }));

    const errors = applyPlan(db, sid, target, days, hit.weekNo);
    if (errors.length) return { error: errors.join("；"), status: 400 };
    return { saved: days.length };
  });

  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, saved: result.saved });
}
