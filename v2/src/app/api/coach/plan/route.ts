import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan, parsePlan } from "@/lib/plan";
import { sampleDays } from "@/lib/seed";
import { cycleWeekOf } from "@/lib/cycles";
import { lastVideoFor } from "@/lib/videos";
import { defaultPlanWeek, programLabel } from "@/lib/program";
import { normalizeProgression, scaleRange, stepRangeFor } from "@/lib/progression";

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
  const week = raw ? weekStart(raw) : await readDb((db) => defaultPlanWeek(db, studentId, todayTaipei()));

  const data = await readDb((db) => {
    const days = db.days.filter((d) => d.studentId === studentId && d.date >= week && d.date <= addDays(week, 6))
      .sort((a, b) => a.date.localeCompare(b.date));
    // 上一週各動作的建議重量，用來算「建議區間」（只在這週屬於某個週期、且不是第 1 週時才有）
    const cycleHit = cycleWeekOf(db.cycles, studentId, week);
    const progression = normalizeProgression(cycleHit?.cycle.progression);
    const prevWeek = addDays(week, -7);
    const prevRange = new Map<string, { min: number; max: number }>();
    if (cycleHit && cycleHit.weekNo > 1) {
      const prevDayIds = new Set(db.days.filter((d) => d.studentId === studentId && d.date >= prevWeek && d.date <= addDays(prevWeek, 6)).map((d) => d.id));
      for (const p of db.prescriptions.filter((x) => prevDayIds.has(x.dayId))) prevRange.set(p.exercise, { min: p.loadMinKg, max: p.loadMaxKg });
    }
    return days.map((d) => ({
      ...d,
      items: db.prescriptions.filter((p) => p.dayId === d.id).sort((a, b) => a.order - b.order)
        .map((p) => {
          const last = lastVideoFor(db, studentId, p.exercise, d.date);
          const range = stepRangeFor(p.exercise, p.isMain, progression);
          const prev = prevRange.get(p.exercise);
          const hint = range && prev
            ? { prevMin: prev.min, prevMax: prev.max, step: range, low: scaleRange(prev.min, prev.max, range[0]), high: scaleRange(prev.min, prev.max, range[1]) }
            : null;
          return { ...p, logged: db.sets.some((s) => s.prescriptionId === p.id), lastVideo: last ? { id: last.id, label: programLabel(db, studentId, last.date) } : null, hint };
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
