import { addDays, todayTaipei } from "@/lib/dates";
import { daysBetween, nextCompetition } from "@/lib/competitions";
import type { Database } from "@/lib/types";

/**
 * 體能－疲勞模型（Banister impulse–response）：
 *   體能(t) = 體能(t−1)·e^(−1/42) + 負荷(t)
 *   疲勞(t) = 疲勞(t−1)·e^(−1/7)  + 負荷(t)
 *   狀態 = 1·體能 − 2·疲勞
 * 參數用文獻常見預設值，不是為每個人擬合出來的，所以只拿來看「趨勢」與「減量時機」，不當成精準預測。
 */
export const FF = { tauFitness: 42, tauFatigue: 7, kFitness: 1, kFatigue: 2 } as const;
/** 沒填整堂 RPE×分鐘 的日子，用正式組估：每組約 3 分鐘 × 那組 RPE（沒有就當 7）。 */
const MIN_PER_SET = 3;
/** 減量時的訓練量比例（減一半）。 */
export const TAPER_FACTOR = 0.5;
const HISTORY_DAYS = 120;

export interface FfPoint { date: string; fitness: number; fatigue: number; form: number; load: number; projected: boolean }
export interface TaperOption { weeks: number; formAtMeet: number }
export interface FitnessFatigue {
  points: FfPoint[];
  /** 今天：體能、疲勞相對於近 8 週自己的平均（%），> 0 表示比平常高 */
  fitnessVsAvg: number | null;
  fatigueVsAvg: number | null;
  /** 有比賽時的減量模擬 */
  meet: { name: string; date: string; daysLeft: number; options: TaperOption[]; bestWeeks: number } | null;
  estimatedDays: number;
  loggedDays: number;
}

/** 每天的訓練負荷（日期 → 負荷）。優先用整堂 RPE × 分鐘；沒有就用正式組估。 */
export function dailyLoads(db: Database, studentId: string): { loads: Map<string, number>; estimated: Set<string> } {
  const loads = new Map<string, number>();
  const estimated = new Set<string>();
  const rxDay = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p.dayId]));
  const byDay = new Map<string, { date: string; est: number }>();
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking) continue;
    const dayId = rxDay.get(s.prescriptionId);
    if (!dayId) continue;
    const date = s.at.slice(0, 10);
    const cur = byDay.get(dayId) ?? { date, est: 0 };
    if (date < cur.date) cur.date = date;
    cur.est += MIN_PER_SET * (s.rpe === 0 ? 0 : s.rpe >= 1 && s.rpe <= 10 ? s.rpe : 7);
    byDay.set(dayId, cur);
  }
  for (const d of db.days) {
    if (d.studentId !== studentId) continue;
    const logged = byDay.get(d.id);
    const date = logged?.date ?? (d.completedAt ? d.completedAt.slice(0, 10) : null);
    if (!date) continue;
    let load: number;
    if (typeof d.sessionRpe === "number" && d.sessionRpe >= 0 && typeof d.sessionMinutes === "number" && d.sessionMinutes > 0) load = d.sessionRpe * d.sessionMinutes;
    else if (logged) { load = logged.est; estimated.add(date); }
    else continue;
    loads.set(date, (loads.get(date) ?? 0) + load);
  }
  return { loads, estimated };
}

function run(start: string, end: string, loadOf: (date: string) => number, init = { fit: 0, fat: 0 }) {
  const df = Math.exp(-1 / FF.tauFitness), dg = Math.exp(-1 / FF.tauFatigue);
  let fit = init.fit, fat = init.fat;
  const out: { date: string; fit: number; fat: number; load: number }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const load = loadOf(d);
    fit = fit * df + load;
    fat = fat * dg + load;
    out.push({ date: d, fit, fat, load });
  }
  return out;
}

const r0 = (x: number) => Math.round(x);
const form = (fit: number, fat: number) => FF.kFitness * fit - FF.kFatigue * fat;

export function fitnessFatigue(db: Database, studentId: string, today = todayTaipei()): FitnessFatigue {
  const { loads, estimated } = dailyLoads(db, studentId);
  const first = [...loads.keys()].sort()[0] ?? today;
  const start = addDays(today, -HISTORY_DAYS);
  const hist = run(start, today, (d) => loads.get(d) ?? 0);
  // 圖從第一筆紀錄前一週開始畫，前面一大段 0 沒有意義
  const shownFrom = first > start ? addDays(first, -7) : start;
  const points: FfPoint[] = hist.filter((h) => h.date >= shownFrom).map((h) => ({ date: h.date, fitness: r0(h.fit), fatigue: r0(h.fat), form: r0(form(h.fit, h.fat)), load: r0(h.load), projected: false }));
  const last = hist[hist.length - 1];

  // 跟「近 8 週的自己」比；紀錄不滿 12 週時體能還在爬升，比較沒有意義
  const recent = hist.slice(-56);
  const longEnough = daysBetween(first, today) >= 84;
  const avg = (k: "fit" | "fat") => recent.reduce((a, h) => a + h[k], 0) / recent.length;
  const vs = (k: "fit" | "fat") => { const a = avg(k); return longEnough && a > 0 ? Math.round(((last[k] - a) / a) * 100) : null; };

  // 以近 4 週平均每天負荷，模擬到比賽日；比較減量 0–4 週（最後幾週負荷減半）哪個比賽當天狀態最好
  const meetRow = nextCompetition((db.competitions ?? []).filter((c) => c.studentId === studentId && c.date > today), today);
  let meet: FitnessFatigue["meet"] = null;
  const last28 = hist.slice(-28);
  const avgLoad = last28.reduce((a, h) => a + h.load, 0) / 28;
  if (meetRow && avgLoad > 0 && daysBetween(today, meetRow.date) <= 120) {
    const daysLeft = daysBetween(today, meetRow.date);
    const maxWeeks = Math.min(4, Math.floor(daysLeft / 7));
    const options: TaperOption[] = [];
    let best = { weeks: 0, f: -Infinity };
    for (let w = 0; w <= maxWeeks; w++) {
      const taperFrom = addDays(meetRow.date, -7 * w);
      // 比賽當天不練
      const sim = run(addDays(today, 1), meetRow.date, (d) => (d === meetRow.date ? 0 : d >= taperFrom ? avgLoad * TAPER_FACTOR : avgLoad), { fit: last.fit, fat: last.fat });
      const end = sim[sim.length - 1];
      const f = form(end.fit, end.fat);
      options.push({ weeks: w, formAtMeet: r0(f) });
      if (f > best.f) best = { weeks: w, f };
    }
    const taperFrom = addDays(meetRow.date, -7 * best.weeks);
    const sim = run(addDays(today, 1), meetRow.date, (d) => (d === meetRow.date ? 0 : d >= taperFrom ? avgLoad * TAPER_FACTOR : avgLoad), { fit: last.fit, fat: last.fat });
    for (const s of sim) points.push({ date: s.date, fitness: r0(s.fit), fatigue: r0(s.fat), form: r0(form(s.fit, s.fat)), load: r0(s.load), projected: true });
    meet = { name: meetRow.name, date: meetRow.date, daysLeft, options, bestWeeks: best.weeks };
  }

  const inRange = (d: string) => d >= start && d <= today;
  return {
    points,
    fitnessVsAvg: vs("fit"),
    fatigueVsAvg: vs("fat"),
    meet,
    estimatedDays: [...estimated].filter(inRange).length,
    loggedDays: [...loads.keys()].filter(inRange).length,
  };
}
