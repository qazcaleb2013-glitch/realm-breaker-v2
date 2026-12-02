import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan, parsePlan } from "@/lib/plan";
import { sampleDays } from "@/lib/seed";
import { cycleWeekOf } from "@/lib/cycles";
import { lastVideoFor } from "@/lib/videos";

async function ownStudent(coachId: string, studentId: string) {
  return readDb((db) => db.students.some((s) => s.id === studentId && s.coachId === coachId));
}

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const url = new URL(req.url);
  const studentId = url.searchParams.get("studentId") ?? "";
  const raw = url.searchParams.get("week");
  if (raw && !isDateKey(raw)) return fail("日期格式錯誤");
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);
  const week = weekStart(raw ?? todayTaipei());

  const data = await readDb((db) => {
    const days = db.days.filter((d) => d.studentId === studentId && d.date >= week && d.date <= addDays(week, 6))
      .sort((a, b) => a.date.localeCompare(b.date));
    return days.map((d) => ({
      ...d,
      items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order)
        .map((p) => {
          const last = lastVideoFor(db, studentId, p.exercise, d.date);
          return { ...p, logged: db.sets.some((s) => s.prescriptionId === p.id), lastVideo: last ? { id: last.id, date: last.date } : null };
        }),
    }));
  });
  const cycle = await readDb((db) => {
    const hit = cycleWeekOf(db.cycles, studentId, week);
    return hit ? { ...hit.cycle, weekNo: hit.weekNo } : null;
  });
  return NextResponse.json({ week, days: data, cycle });
}

export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const studentId = str(body?.studentId, 100);
  if (!isDateKey(body?.week)) return fail("缺少週起始日");
  const week = weekStart(body.week);
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);

  const parsed = body?.sample === true ? { days: sampleDays(week), errors: [] as string[] } : parsePlan(body?.days, week);
  const { days, errors } = parsed;
  if (errors.length) return NextResponse.json({ error: "課表有問題，沒有儲存", errors }, { status: 400 });
  const fromCycle = await readDb((db) => cycleWeekOf(db.cycles, studentId, week)?.weekNo ?? null);
  const weekNo = fromCycle ?? (Number.isInteger(body?.weekNo) && (body?.weekNo as number) > 0 ? (body?.weekNo as number) : 1);

  const blockers = await mutateDb((db) => applyPlan(db, studentId, week, days, weekNo));
  if (blockers.length) return NextResponse.json({ error: "有已記錄的動作不能改，沒有儲存", errors: blockers }, { status: 409 });
  return NextResponse.json({ ok: true, saved: days.length });
}
