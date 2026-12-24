import { addDays, weekStart } from "@/lib/dates";
import { CURVE, CURVE_STATUS_LABEL, buildCurveReport, type CurveStatus } from "@/lib/progression-curve";
import { LIFT_LABEL, type Lift } from "@/lib/analytics";
import { rpeIsPicked, targetRpeResolver } from "@/lib/rpe-target";
import { studentE1rm } from "@/lib/rpe-table";
import { buildSetIndex, setsOfRxIds, type SetIndex } from "@/lib/set-index";
import type { Database } from "@/lib/types";

type Tone = "good" | "warn" | "info";

/** 一項恢復數據：這週平均 vs 前 3 週平均。 */
export interface RecoveryMetric {
  key: "restingHr" | "hrv" | "sleepHours" | "soreness";
  label: string;
  unit: string;
  now: number;
  base: number | null;
  /** 和前 3 週差多少（HRV 用 %，其他用原單位） */
  diff: number | null;
  tone: Tone;
  /** 這週填了幾天 */
  days: number;
}

export interface LiftResponse {
  lift: Lift;
  label: string;
  status: CurveStatus;
  statusLabel: string;
  tone: Tone;
  /** 這週頂組換算的估計 1RM 和前一週比（%）；不夠資料就 null */
  e1rmChangePct: number | null;
  /** 最重要的一兩句：完成組數、RPE 偏差、吸收情況 */
  notes: string[];
}

/** 排課時給教練看：這位學員在 refWeek 那週的反應（恢復＋適應）。 */
export interface WeekResponse {
  /** 看的是哪一週（週一） */
  weekStart: string;
  /** 這週還沒過完 */
  inProgress: boolean;
  recovery: RecoveryMetric[];
  lifts: LiftResponse[];
}

const round1 = (v: number) => Math.round(v * 10) / 10;
function mean(values: (number | null | undefined)[]): number | null {
  const list = values.filter((v): v is number => typeof v === "number" && v > 0);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

const STATUS_TONE: Record<CurveStatus, Tone> = { on_track: "good", room: "good", over: "warn", fatigue: "warn", stall: "warn", no_data: "info" };

/**
 * 反應看哪一週：排未來的週時看「這週」（最新的反應），看這週或以前就看那週本身。
 */
export function responseWeekFor(viewedWeek: string, today: string): string {
  const now = weekStart(today);
  return viewedWeek > now ? now : weekStart(viewedWeek);
}

export function weekResponse(db: Database, studentId: string, refWeek: string, today: string): WeekResponse {
  const end = addDays(refWeek, 6);
  const mine = db.readiness.filter((r) => r.studentId === studentId);
  const thisWeek = mine.filter((r) => r.date >= refWeek && r.date <= end);
  const before = mine.filter((r) => r.date >= addDays(refWeek, -21) && r.date < refWeek);
  const { hrvDropPct, rhrRiseBpm, sleepDropH } = CURVE.recovery;
  const recovery: RecoveryMetric[] = [];
  const filled = (k: RecoveryMetric["key"]) => thisWeek.filter((r) => typeof r[k] === "number" && (r[k] as number) > 0).length;

  const rhr = mean(thisWeek.map((r) => r.restingHr));
  if (rhr != null) {
    const base = mean(before.map((r) => r.restingHr));
    const diff = base != null ? round1(rhr - base) : null;
    recovery.push({ key: "restingHr", label: "靜態心跳", unit: "bpm", now: round1(rhr), base: base != null ? round1(base) : null, diff, tone: diff == null ? "info" : diff >= rhrRiseBpm ? "warn" : "good", days: filled("restingHr") });
  }
  const hrv = mean(thisWeek.map((r) => r.hrv));
  if (hrv != null) {
    const base = mean(before.map((r) => r.hrv));
    const diff = base != null ? round1(((hrv - base) / base) * 100) : null;
    recovery.push({ key: "hrv", label: "HRV", unit: "ms", now: round1(hrv), base: base != null ? round1(base) : null, diff, tone: diff == null ? "info" : diff <= -hrvDropPct ? "warn" : "good", days: filled("hrv") });
  }
  const sleep = mean(thisWeek.map((r) => r.sleepHours));
  if (sleep != null) {
    const base = mean(before.map((r) => r.sleepHours));
    const diff = base != null ? round1(sleep - base) : null;
    recovery.push({ key: "sleepHours", label: "睡眠", unit: "小時", now: round1(sleep), base: base != null ? round1(base) : null, diff, tone: diff == null ? "info" : -diff >= sleepDropH ? "warn" : "good", days: filled("sleepHours") });
  }
  const sore = mean(thisWeek.map((r) => r.soreness));
  if (sore != null) {
    const base = mean(before.map((r) => r.soreness));
    const diff = base != null ? round1(sore - base) : null;
    // 痠痛 1–5：平均 4 以上，或比前 3 週高 1 以上算警示
    recovery.push({ key: "soreness", label: "痠痛", unit: "/5", now: round1(sore), base: base != null ? round1(base) : null, diff, tone: sore >= 4 || (diff != null && diff >= 1) ? "warn" : "good", days: filled("soreness") });
  }

  const report = buildCurveReport(db, studentId, addDays(refWeek, 7));
  const lifts: LiftResponse[] = [];
  for (const l of report.lifts) {
    const latest = l.weeks.find((w) => w.weekStart === refWeek);
    if (!latest) continue;
    const previous = [...l.weeks].reverse().find((w) => w.weekStart < refWeek) ?? null;
    const e1rmChangePct = latest.topE1rm != null && previous?.topE1rm != null ? round1(((latest.topE1rm - previous.topE1rm) / previous.topE1rm) * 100) : null;
    const notes = [...l.responses.filter((r) => r.tone === "warn"), ...l.responses.filter((r) => r.tone === "good")]
      .filter((r) => !r.text.startsWith("學員備註")).slice(0, 2).map((r) => r.text);
    lifts.push({ lift: l.lift, label: LIFT_LABEL[l.lift], status: l.status, statusLabel: CURVE_STATUS_LABEL[l.status], tone: STATUS_TONE[l.status], e1rmChangePct, notes });
  }
  return { weekStart: refWeek, inProgress: end >= today, recovery, lifts };
}

/** 一個動作在某一天的強度：正式組平均、頂組、RPE 偏差、頂組換算的估計 1RM。 */
export interface DayIntensity {
  sets: number;
  avgKg: number;
  top: { kg: number; reps: number; rpe: number | null; targetRpe: number | null };
  /** 正式組平均（RPE − 目標），只算學員自己點的 RPE */
  rpeGap: number | null;
  /** 頂組換算的估計 1RM（頂組 RPE 是學員自己點的才有） */
  e1rm: number | null;
}

/** 算一天強度需要的、同一份資料底下可以共用的東西（目標 RPE 判斷、個人 e1RM 表、處方／組索引）。只在單次計算裡用。 */
export interface IntensityContext { targetOf: ReturnType<typeof targetRpeResolver>; est: ReturnType<typeof studentE1rm>; idx: SetIndex }
export function intensityContext(db: Database, studentId: string): IntensityContext {
  return { targetOf: targetRpeResolver(db), est: studentE1rm(db, studentId), idx: buildSetIndex(db) };
}

/** 一天裡每個動作（以名稱）的強度。只算正式組、重量 > 0、不是替代動作、不是測試組。ctx 可由呼叫端建一次後重複用（同一份 db）。 */
export function dayIntensity(db: Database, studentId: string, dayId: string, ctx: IntensityContext = intensityContext(db, studentId)): Map<string, DayIntensity> {
  const rxs = ctx.idx.rxByDay.get(dayId) ?? [];
  const { targetOf, est } = ctx;
  const out = new Map<string, DayIntensity>();
  for (const name of new Set(rxs.map((p) => p.exercise))) {
    const mine = rxs.filter((p) => p.exercise === name);
    const ids = new Map(mine.map((p) => [p.id, p]));
    const sets = setsOfRxIds(db, ctx.idx, ids.keys()).filter((s) => s.studentId === studentId && s.isWorking && !s.isTest && !s.substitute && s.loadKg > 0 && s.reps >= 1);
    if (!sets.length) continue;
    const top = sets.reduce((b, s) => (s.loadKg > b.loadKg || (s.loadKg === b.loadKg && s.reps > b.reps) ? s : b));
    // MRS（做到技術力竭）不是 RPE 尺度，不算 RPE 偏差和估計 1RM
    const rpeScale = (s: (typeof sets)[number]) => ids.get(s.prescriptionId)!.effort !== "mrs" && rpeIsPicked(s) && s.rpe > 0;
    const gaps = sets.filter(rpeScale).map((s) => s.rpe - targetOf(ids.get(s.prescriptionId)!, s)).filter((g) => Number.isFinite(g));
    const topPicked = rpeScale(top);
    const target = targetOf(ids.get(top.prescriptionId)!, top);
    out.set(name, {
      sets: sets.length,
      avgKg: round1(sets.reduce((a, s) => a + s.loadKg, 0) / sets.length),
      top: { kg: top.loadKg, reps: top.reps, rpe: topPicked ? top.rpe : null, targetRpe: target > 0 ? target : null },
      rpeGap: gaps.length ? round1(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
      e1rm: topPicked ? est.forExercise(name, top.loadKg, top.reps, top.rpe).e1rm : null,
    });
  }
  return out;
}

/** 上週同一天的對照：dayNo 是這天在這週是 D 幾；上週沒有這個 D 時 date 是 null。planned 是上週那天排了哪些動作（分辨「沒排」和「有排沒記錄」）。 */
export interface SameDayRef { dayNo: number; date: string | null; items: Record<string, DayIntensity>; planned: string[] }

/**
 * 「上週同一天」：依練習日編號對應，這週 D1 對上週 D1、D2 對 D2（第 n 個練習日依日期排序），不看星期幾。
 * 回傳這週每個日期 → 對照資料。
 */
export function sameDayLastWeek(db: Database, studentId: string, week: string): Record<string, SameDayRef> {
  const inWeek = (w: string) => db.days.filter((d) => d.studentId === studentId && d.date >= w && d.date <= addDays(w, 6)).sort((a, b) => a.date.localeCompare(b.date));
  const now = inWeek(week);
  const prev = inWeek(addDays(week, -7));
  let ctx: IntensityContext | undefined;
  const out: Record<string, SameDayRef> = {};
  now.forEach((d, i) => {
    const p = prev[i];
    out[d.date] = p
      ? { dayNo: i + 1, date: p.date, items: Object.fromEntries(dayIntensity(db, studentId, p.id, (ctx ??= intensityContext(db, studentId)))), planned: [...new Set((ctx.idx.rxByDay.get(p.id) ?? []).map((x) => x.exercise.trim()))] }
      : { dayNo: i + 1, date: null, items: {}, planned: [] };
  });
  return out;
}
