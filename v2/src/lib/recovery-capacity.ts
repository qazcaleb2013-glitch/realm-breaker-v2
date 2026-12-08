import { e1rm, liftOf, weeklyProgress, type Lift } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import { daysBetween } from "@/lib/competitions";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { dots } from "@/lib/leaderboard";
import { profileSummary, type ProfileSummary } from "@/lib/profile";
import { levelAt } from "@/lib/self-compare";
import type { Database } from "@/lib/types";

/**
 * 個體恢復力四要素（只用這位學員自己的紀錄；只是參考，不會改課表）：
 *  1. 單位增益尺度：每 10 個有效組（RPE ≥ 7 的正式組）換到多少 % 的估計 1RM 進步
 *  2. 單位恢復速度（深蹲基準）：蹲完一堂後，隔幾天再蹲表現才回到自己的平常水準
 *  3. 浮動微週期恢復上限：一週做到幾個有效組，下一週表現還撐得住（會隨時間浮動，所以看近 12 週）
 *  4. 抗逆性－超級適應：訓練量突然拉高的那週之後 1–3 週，估計 1RM 有沒有反彈得比之前高
 * 「表現 %」= 那組估計 1RM ÷ 同一項前後 21 天的中位數 − 1，可以排除長期進步的趨勢，只看當天狀態。
 */
export const WINDOW_WEEKS = 12;
export const HARD_RPE = 7;
const REF_DAYS = 21;
const OVERREACH_RATIO = 1.25;
const LIFTS: Lift[] = ["squat", "bench", "deadlift"];

interface Obs { date: string; lift: Lift; est: number; dev: number; perf: number | null }
interface Hard { date: string; lift: Lift | null }

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

function collect(db: Database, studentId: string): { obs: Obs[]; hard: Hard[] } {
  const lib = libraryFor(db, studentId);
  const rxs = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));
  const raw: Omit<Obs, "perf">[] = [];
  const hard: Hard[] = [];
  for (const s of db.sets) {
    const rx = rxs.get(s.prescriptionId);
    if (!rx || s.studentId !== studentId || !s.isWorking) continue;
    const date = s.at.slice(0, 10);
    const conv = s.substitute ? null : toCompetitionKg(lib, rx.exercise, s.loadKg);
    const lift = s.substitute ? null : conv?.lift ?? liftOf(rx.exercise);
    if (s.rpe >= HARD_RPE) hard.push({ date, lift });
    if (!lift || !rx.isMain || (rx.effort ?? "rpe") !== "rpe" || s.reps < 1 || s.reps > 10 || !(s.rpe >= 6 && s.rpe <= 10)) continue;
    const est = e1rm(conv ? conv.kg : s.loadKg, s.reps, s.rpe);
    if (est !== null) raw.push({ date, lift, est, dev: s.rpe - rx.targetRpe });
  }
  const obs = raw.map((o) => {
    const from = addDays(o.date, -REF_DAYS), to = addDays(o.date, REF_DAYS);
    const ref = raw.filter((x) => x.lift === o.lift && x.date >= from && x.date <= to).map((x) => x.est);
    return { ...o, perf: ref.length >= 3 ? (o.est / median(ref) - 1) * 100 : null };
  });
  return { obs, hard };
}

// ---------- 1. 單位增益尺度 ----------
export interface GainScale { perLift: { lift: Lift; gainPct: number; hardSets: number; per10: number }[]; per10: number | null }
export function gainScale(obs: Obs[], hard: Hard[], from: string, to: string): GainScale {
  const perLift: GainScale["perLift"] = [];
  for (const lift of LIFTS) {
    const best = (a: string, b: string) => { const xs = obs.filter((o) => o.lift === lift && o.date >= a && o.date <= b).map((o) => o.est); return xs.length ? Math.max(...xs) : null; };
    const start = best(from, addDays(from, 27)), end = best(addDays(to, -27), to);
    const n = hard.filter((h) => h.lift === lift && h.date >= from && h.date <= to).length;
    if (start === null || end === null || n < 10) continue;
    const gainPct = (end / start - 1) * 100;
    perLift.push({ lift, gainPct: r1(gainPct), hardSets: n, per10: r2((gainPct / n) * 10) });
  }
  return { perLift, per10: perLift.length ? r2(mean(perLift.map((x) => x.per10))) : null };
}

// ---------- 2. 單位恢復速度（深蹲基準） ----------
export interface RecoverySpeed {
  pairs: number;
  buckets: { label: string; n: number; perf: number | null }[];
  /** 估計表現回到平常水準需要幾天 */
  recoveryDays: number | null;
  /** 每堂深蹲平均幾個有效組 */
  avgHardSets: number | null;
  /** 每 5 個深蹲有效組約需幾天恢復 */
  daysPer5Sets: number | null;
}
const BUCKETS = [{ label: "隔 1–2 天", lo: 1, hi: 2 }, { label: "隔 3 天", lo: 3, hi: 3 }, { label: "隔 4–5 天", lo: 4, hi: 5 }, { label: "隔 6–7 天", lo: 6, hi: 7 }];
export function recoverySpeed(obs: Obs[], hard: Hard[], from: string, to: string): RecoverySpeed {
  const sq = obs.filter((o) => o.lift === "squat" && o.date >= addDays(from, -7) && o.date <= to);
  const dates = [...new Set(sq.map((o) => o.date))].sort();
  const pts: { gap: number; perf: number; stim: number }[] = [];
  for (let i = 1; i < dates.length; i++) {
    const gap = daysBetween(dates[i - 1], dates[i]);
    if (dates[i] < from || gap < 1 || gap > 7) continue;
    const ps = sq.filter((o) => o.date === dates[i] && o.perf !== null).map((o) => o.perf as number);
    if (!ps.length) continue;
    pts.push({ gap, perf: mean(ps), stim: hard.filter((h) => h.lift === "squat" && h.date === dates[i - 1]).length });
  }
  const buckets = BUCKETS.map((b) => { const xs = pts.filter((p) => p.gap >= b.lo && p.gap <= b.hi).map((p) => p.perf); return { label: b.label, n: xs.length, perf: xs.length ? r1(mean(xs)) : null }; });
  let recoveryDays: number | null = null;
  if (pts.length >= 5) {
    // 表現 % 對間隔天數做直線回歸，找表現回到 0（平常水準）的天數
    const mx = mean(pts.map((p) => p.gap)), my = mean(pts.map((p) => p.perf));
    const sxx = pts.reduce((a, p) => a + (p.gap - mx) ** 2, 0);
    if (sxx > 0) {
      const b = pts.reduce((a, p) => a + (p.gap - mx) * (p.perf - my), 0) / sxx;
      const a = my - b * mx;
      if (b > 0.05) recoveryDays = r1(Math.min(7, Math.max(1, -a / b)));
      else if (my >= 0) recoveryDays = r1(Math.max(1, Math.min(...pts.map((p) => p.gap))));
    }
  }
  const stims = pts.map((p) => p.stim).filter((x) => x > 0);
  const avgHardSets = stims.length ? r1(mean(stims)) : null;
  return { pairs: pts.length, buckets, recoveryDays, avgHardSets, daysPer5Sets: recoveryDays !== null && avgHardSets ? r1((recoveryDays / avgHardSets) * 5) : null };
}

// ---------- 3. 浮動微週期恢復上限 ----------
export interface WeekRow { week: string; hardSets: number; perf: number | null; rpeDev: number | null }
export interface Ceiling { weeks: WeekRow[]; evaluated: number; ceiling: number | null; breachMin: number | null; thisWeek: number; lastWeek: number }
function weekRows(obs: Obs[], hard: Hard[], from: string, to: string): WeekRow[] {
  const rows: WeekRow[] = [];
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
    const e = addDays(w, 6);
    const o = obs.filter((x) => x.date >= w && x.date <= e);
    const ps = o.filter((x) => x.perf !== null).map((x) => x.perf as number);
    rows.push({ week: w, hardSets: hard.filter((h) => h.date >= w && h.date <= e).length, perf: ps.length ? r2(mean(ps)) : null, rpeDev: o.length ? r2(mean(o.map((x) => x.dev))) : null });
  }
  return rows;
}
export function ceiling(obs: Obs[], hard: Hard[], from: string, to: string): Ceiling {
  const weeks = weekRows(obs, hard, from, to);
  let ceilingV: number | null = null, breach: number | null = null, evaluated = 0;
  for (let i = 0; i + 1 < weeks.length; i++) {
    const a = weeks[i], b = weeks[i + 1];
    if (a.hardSets === 0 || a.perf === null || b.perf === null || a.rpeDev === null || b.rpeDev === null) continue;
    evaluated++;
    const ok = b.perf - a.perf >= -1.5 && b.rpeDev - a.rpeDev <= 0.5;
    if (ok) ceilingV = Math.max(ceilingV ?? 0, a.hardSets);
    else breach = Math.min(breach ?? Infinity, a.hardSets);
  }
  const cur = weekStart(to);
  return { weeks, evaluated, ceiling: ceilingV, breachMin: breach, thisWeek: weeks.find((w) => w.week === cur)?.hardSets ?? 0, lastWeek: weeks.find((w) => w.week === addDays(cur, -7))?.hardSets ?? 0 };
}

// ---------- 4. 抗逆性－超級適應 ----------
export interface Resilience { events: { week: string; ratio: number; reboundPct: number }[]; avgRebound: number | null; level: "strong" | "neutral" | "weak" | null }
export function resilience(obs: Obs[], hard: Hard[], from: string, to: string): Resilience {
  const weeks = weekRows(obs, hard, addDays(from, -28), to);
  const events: Resilience["events"] = [];
  for (let i = 4; i < weeks.length; i++) {
    const w = weeks[i];
    if (w.week < weekStart(from) || addDays(w.week, 27) > to) continue; // 之後要有 3 週可以看
    const prev = weeks.slice(i - 4, i).filter((x) => x.hardSets > 0);
    if (prev.length < 2) continue;
    const base = mean(prev.map((x) => x.hardSets));
    if (w.hardSets < base * OVERREACH_RATIO || w.hardSets < 8) continue;
    const ch: number[] = [];
    for (const lift of LIFTS) {
      const pre = obs.filter((o) => o.lift === lift && o.date >= addDays(w.week, -14) && o.date < w.week).map((o) => o.est);
      const post = obs.filter((o) => o.lift === lift && o.date > addDays(w.week, 6) && o.date <= addDays(w.week, 27)).map((o) => o.est);
      if (pre.length && post.length) ch.push((Math.max(...post) / Math.max(...pre) - 1) * 100);
    }
    if (ch.length) events.push({ week: w.week, ratio: r2(w.hardSets / base), reboundPct: r1(mean(ch)) });
  }
  const avg = events.length ? r1(mean(events.map((e) => e.reboundPct))) : null;
  return { events, avgRebound: avg, level: avg === null ? null : avg > 1 ? "strong" : avg < -1 ? "weak" : "neutral" };
}

// ---------- 整合 ----------
export interface CapacityWindow { from: string; to: string; gain: GainScale; speed: RecoverySpeed; ceiling: Ceiling; resilience: Resilience }
export interface RecoveryCapacity {
  profile: ProfileSummary;
  /** 三項估計 1RM 總和 ÷ 體重，與 DOTS（體重來自基本資料／每日紀錄） */
  relStrength: { total: number; perBw: number; dots: number } | null;
  now: CapacityWindow;
  /** 前一段 12 週，用來看長期變化 */
  before: CapacityWindow;
}

export function capacityWindow(db: Database, studentId: string, to: string): CapacityWindow {
  const { obs, hard } = collect(db, studentId);
  const from = addDays(to, -(WINDOW_WEEKS * 7 - 1));
  return { from, to, gain: gainScale(obs, hard, from, to), speed: recoverySpeed(obs, hard, from, to), ceiling: ceiling(obs, hard, from, to), resilience: resilience(obs, hard, from, to) };
}

export function recoveryCapacity(db: Database, studentId: string, today: string): RecoveryCapacity {
  const profile = profileSummary(db, studentId, today);
  const weeks = weeklyProgress(db, studentId).sort((a, b) => a.week.localeCompare(b.week));
  const lv = LIFTS.map((l) => levelAt(weeks, l, weekStart(today)));
  const total = lv.every((x) => x !== null) ? r1(lv.reduce((a, x) => a + (x as number), 0)) : null;
  const sex = db.students.find((s) => s.id === studentId)?.sex ?? "M";
  const bw = profile.bodyweightKg;
  return {
    profile,
    relStrength: total && bw ? { total, perBw: r2(total / bw), dots: r1(dots(total, bw, sex)) } : null,
    now: capacityWindow(db, studentId, today),
    before: capacityWindow(db, studentId, addDays(today, -WINDOW_WEEKS * 7)),
  };
}
