import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getCoachCustomExerciseEntries, recordCustomExercises } from "@/lib/custom-exercises";
import { mutateDb, readDb } from "@/lib/db";
import { addDays, isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { applyPlan, parsePlan } from "@/lib/plan";
import { sampleDays } from "@/lib/seed";
import { templateDays } from "@/lib/templates";
import { cycleWeekOf } from "@/lib/cycles";
import { lastVideoFor } from "@/lib/videos";
import { dayStatus, defaultPlanWeek, programLabel } from "@/lib/program";
import { midpoint, normalizeProgression, stepRangeFor, suggestRange } from "@/lib/progression";
import { liftOf } from "@/lib/analytics";
import { loadStepFor } from "@/lib/load-step";
import { VIDEO_ENABLED } from "@/lib/features";
import { evalWebhookConfigured } from "@/lib/eval-webhook";
import { setsOfRx, setsOfRxIds } from "@/lib/set-index";
import { lastWeekStats } from "@/lib/last-week-stats";
import { dayIntensity, intensityContext, responseWeekFor, sameDayLastWeek, weekResponse } from "@/lib/week-response";
import type { StudentWeeklyEvaluationRecord } from "@/lib/types";

const mdShort = (d: string) => d.slice(5).replace("-", "/");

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
    // 這個請求用的索引：處方依課分桶、組依處方分桶（Map 查詢，結果與逐處方全表掃描相同）
    const ictx = intensityContext(db, studentId);
    const idx = ictx.idx;
    const days = db.days.filter((d) => d.studentId === studentId && d.date >= week && d.date <= addDays(week, 6))
      .sort((a, b) => a.date.localeCompare(b.date));
    // 上一週各動作的建議重量，用來算「建議區間」（只在這週屬於某個週期、且不是第 1 週時才有）
    const cycleHit = cycleWeekOf(db.cycles, studentId, week);
    const student = db.students.find((s) => s.id === studentId);
    const progression = normalizeProgression(cycleHit?.cycle.progression);
    const prevWeek = addDays(week, -7);
    // 基準 = 上週實際正式組的平均重量；沒紀錄就用上週課表區間的中點
    const prevBase = new Map<string, { avg: number | null; top: number | null; planned: number | null }>();
    if (cycleHit && cycleHit.weekNo > 1) {
      const prevDayIds = new Set(db.days.filter((d) => d.studentId === studentId && d.date >= prevWeek && d.date <= addDays(prevWeek, 6)).map((d) => d.id));
      const prevRx = db.prescriptions.filter((x) => prevDayIds.has(x.dayId));
      for (const p of prevRx) {
        const cur = prevBase.get(p.exercise) ?? { avg: null, top: null, planned: null };
        prevBase.set(p.exercise, { ...cur, planned: p.loadMaxKg > 0 ? midpoint(p.loadMinKg, p.loadMaxKg) : cur.planned });
      }
      // 平均要用「所有組」重算，不是各處方平均的平均
      for (const name of new Set(prevRx.map((p) => p.exercise))) {
        const ids = new Set(prevRx.filter((p) => p.exercise === name).map((p) => p.id));
        const loads = setsOfRxIds(db, idx, ids).filter((s) => s.isWorking && s.loadKg > 0).map((s) => s.loadKg);
        if (loads.length) {
          const b = prevBase.get(name)!;
          b.avg = Math.round((loads.reduce((a, c) => a + c, 0) / loads.length) * 100) / 100;
          b.top = Math.max(...loads);
        }
      }
    }
    return days.map((d) => ({
      ...d,
      // 教練「本週」看板用：這天的狀態（已完成／還沒做／沒練）
      status: dayStatus(db, d, idx).status,
      // 這天每個動作實際的強度（和上週同一天比用）
      intensity: Object.fromEntries(dayIntensity(db, studentId, d.id, ictx)),
      items: [...(idx.rxByDay.get(d.id) ?? [])].sort((a, b) => a.order - b.order)
        .map((p) => {
          const last = lastVideoFor(db, studentId, p.exercise, d.date);
          const range = stepRangeFor(p.exercise, p.isMain, progression);
          const prev = prevBase.get(p.exercise);
          const baseKg = prev ? prev.avg ?? prev.planned : null;
          const hint = range && prev && baseKg
            ? { basis: prev.avg !== null ? "actual" as const : "plan" as const, baseKg, topKg: prev.top, step: range, suggested: suggestRange(baseKg, range, loadStepFor(student, liftOf(p.exercise))) }
            : null;
          // 實際做了什麼：正式組數、最重的一組（看板上跟計畫並排）
          const working = setsOfRx(db, idx, p.id).filter((s) => s.isWorking);
          const best = working.reduce<(typeof working)[number] | null>((b, s) => (!b || s.loadKg > b.loadKg || (s.loadKg === b.loadKg && s.reps > b.reps) ? s : b), null);
          const actual = { done: working.length, best: best ? { kg: best.loadKg, reps: best.reps, rpe: best.rpe } : null };
          return { ...p, logged: idx.setPosByRx.has(p.id), actual, lastVideo: VIDEO_ENABLED && last ? { id: last.id, label: programLabel(db, studentId, last.date) } : null, hint };
        }),
    }));
  });
  const cycle = await readDb((db) => {
    const hit = cycleWeekOf(db.cycles, studentId, week);
    return hit ? { ...hit.cycle, weekNo: hit.weekNo } : null;
  });
  // 排課參考：上一週每個動作的正式組平均重量與 Top set（不管有沒有週期都給；畫面用動作名稱對應，改了動作也查得到）
  const lastWeek = await readDb((db) => Object.fromEntries(lastWeekStats(db, studentId, week)));
  // 上週同一天（第 n 個練習日對第 n 個）每個動作的強度；排課時並排看
  const sameDay = await readDb((db) => sameDayLastWeek(db, studentId, week));
  // 這位學員這週的反應：恢復（靜態心跳、HRV、睡眠、痠痛）和各主項的適應狀況
  const today = todayTaipei();
  const response = await readDb((db) => weekResponse(db, studentId, responseWeekFor(week, today), today));
  // AI 週評估清單（供排課頁內嵌閱讀器顯示最新一週或切換已評估週次）
  const aiEvaluations = await readDb((db) => {
    const evals = (db.studentWeeklyEvaluations ?? []).filter((ev) => ev.studentId === studentId);
    const reports = (db.studentWeeklyReports ?? []).filter((r) => r.studentId === studentId);
    const sentByWeek = new Map<string, string | null>();
    for (const r of reports) {
      if (r.evalWebhookSentAt) sentByWeek.set(r.week, r.evalWebhookSentAt);
    }
    const grouped = new Map<string, StudentWeeklyEvaluationRecord[]>();
    for (const ev of evals) {
      const list = grouped.get(ev.week) ?? [];
      list.push(ev);
      grouped.set(ev.week, list);
    }
    for (const [w, sentAt] of sentByWeek) {
      if (sentAt && !grouped.has(w)) grouped.set(w, []);
    }
    const weeks = [...grouped.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 12)
      .map(([w, list]) => {
        const end = addDays(w, 6);
        const cyc = cycleWeekOf(db.cycles, studentId, w);
        const prefix = cyc ? `W${cyc.weekNo} · ` : "";
        return {
          week: w,
          label: `${prefix}${mdShort(w)} 至 ${mdShort(end)}`,
          evaluations: [...list].sort((a, b) =>
            a.event === b.event ? 0 : a.event === "weekly_report_ready" ? -1 : 1,
          ),
          evalWebhookSentAt: sentByWeek.get(w) ?? null,
        };
      });
    return {
      weeks,
      evalWebhookConfigured: evalWebhookConfigured(),
    };
  });
  return NextResponse.json({ week, days: data, cycle, lastWeek, sameDay, response, aiEvaluations });
}

export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const studentId = str(body?.studentId, 100);
  if (!isDateKey(body?.week)) return fail("缺少週起始日");
  const week = weekStart(body.week);
  if (!(await ownStudent(gate.user.profileId, studentId))) return fail("找不到學員", 404);

  const tpl = typeof body?.template === "string" ? templateDays(body.template, week) : null;
  if (typeof body?.template === "string" && !tpl) return fail("找不到這個範本");
  const parsed = tpl ? parsePlan(tpl, week) : body?.sample === true ? { days: sampleDays(week), errors: [] as string[] } : parsePlan(body?.days, week);
  const { days, errors } = parsed;
  if (errors.length) return NextResponse.json({ error: "課表有問題，沒有儲存", errors }, { status: 400 });
  const fromCycle = await readDb((db) => cycleWeekOf(db.cycles, studentId, week)?.weekNo ?? null);
  const weekNo = fromCycle ?? (Number.isInteger(body?.weekNo) && (body?.weekNo as number) > 0 ? (body?.weekNo as number) : 1);

  const partial = body?.partial === true;
  const deleteDates = Array.isArray(body?.deleteDates) ? (body.deleteDates as unknown[]).filter(isDateKey).map(String) : [];
  const outcome = await mutateDb((db) => {
    const blockers = applyPlan(db, studentId, week, days, weekNo, { partial, deleteDates });
    if (blockers.length) return { blockers, customExercises: [] as string[], customExerciseItems: [] as ReturnType<typeof getCoachCustomExerciseEntries> };
    const usedNames = days.flatMap((d) => d.items.map((it) => it.exercise));
    recordCustomExercises(db, gate.user.profileId, usedNames);
    const customExerciseItems = getCoachCustomExerciseEntries(db, gate.user.profileId);
    return { blockers, customExercises: customExerciseItems.map((e) => e.name), customExerciseItems };
  });
  if (outcome.blockers.length) return NextResponse.json({ error: "這天有學員已記錄的動作，不能改，沒有儲存。要排新的課請換到本週或開新週期", errors: outcome.blockers }, { status: 409 });
  return NextResponse.json({ ok: true, saved: days.length, customExercises: outcome.customExercises, customExerciseItems: outcome.customExerciseItems });
}
