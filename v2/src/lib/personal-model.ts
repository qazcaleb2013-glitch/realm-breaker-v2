import { e1rm, liftOf } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import type { Database } from "@/lib/types";

export type ModelLift = "squat" | "bench" | "deadlift";
export const MODEL_LIFTS: ModelLift[] = ["squat", "bench", "deadlift"];

/** 通用表（Epley）：%1RM = 1 ÷ (1 + 有效次數 / 30)，有效次數 = 次數 + (10 − RPE)。 */
export const genericPct = (n: number) => (n <= 1 ? 1 : 1 / (1 + n / 30));
const MAX_N = 12;
/** 通用表（有效次數 1..12），跟個人表用同樣方式內插比較。 */
export const GENERIC_PCT = Array.from({ length: MAX_N }, (_, i) => genericPct(i + 1));

/**
 * 三項各自的起點曲線：用「RPE 10 做 5 下 = 1RM 的幾 %」描述（越高 = 同樣 % 做得越多下，疲勞上升越慢）。
 * 預設是常見的教練經驗：臥推同 % 能做比較多下、硬舉比較少下；研究結果並不一致，所以教練可以替每位學員調整。
 * 個人資料越多，表格越以自己的紀錄為準（起點只在資料少時有影響）。
 */
export const LIFT_PRIOR_P5: Record<ModelLift, number> = { squat: 0.857, bench: 0.87, deadlift: 0.84 };
export const PRIOR_P5_MIN = 0.8;
export const PRIOR_P5_MAX = 0.92;
/** 由「5 下 @RPE10 的 %」換成曲線：%1RM = 1 ÷ (1 + n / k)，k = 5p ÷ (1 − p)。 */
export const priorPct = (p5: number, n: number) => (n <= 1 ? 1 : 1 / (1 + n / ((5 * p5) / (1 - p5))));
export const priorTable = (p5: number) => Array.from({ length: MAX_N }, (_, i) => priorPct(p5, i + 1));
/** 個人資料要多少筆才「蓋過」通用表（貝氏收縮的先驗強度）。 */
const PRIOR_N = 3;

interface Obs { lift: ModelLift; date: string; dayId: string; rxId: string; setNo: number; kg: number; reps: number; rpe: number; n: number; targetRpe: number }

export interface LiftModel {
  lift: ModelLift;
  /** 這一項的起點曲線（有效次數 1..12 → %1RM） */
  prior: number[];
  /** 起點：RPE 10 做 5 下 = 1RM 的幾 %（0–1） */
  priorP5: number;
  /** 起點是預設值還是教練替這位學員調整過 */
  priorSource: "default" | "coach";
  /** 有效次數 1..12 對應的 %1RM（個人化後，0–1） */
  pct: number[];
  /** 每個有效次數的個人資料筆數 */
  count: number[];
  /** 個人量測誤差（相對值，例 0.035 = 3.5%） */
  noise: number;
  samples: number;
  /** 同一堂、同重量連續組：每多一組 RPE 上升多少 */
  rpePerSet: number | null;
  /** 同上：每多一組 e1RM 掉多少 %（疲勞造成的表現下降） */
  dropPerSetPct: number | null;
  /** 近 8 週，每週 RPE 比目標多出的趨勢（每週漂移） */
  rpeDriftPerWeek: number | null;
  /** 照目前漂移速度，大約再幾週 RPE 會比目標高 1（建議考慮減量） */
  weeksToDeload: number | null;
  /** 今天的 1RM 預測 */
  today: DailyMax | null;
}
export interface DailyMax { mean: number; sd: number; prior: number; priorSd: number; sets: { kg: number; reps: number; rpe: number; est: number }[] }
export interface PersonalModel { lifts: LiftModel[] }

function collect(db: Database, studentId: string, since: string): Obs[] {
  const lib = libraryFor(db, studentId);
  const out: Obs[] = [];
  for (const s of db.sets) {
    if (s.studentId !== studentId || s.substitute || !(s.loadKg > 0) || s.reps < 1 || s.reps > 10 || !(s.rpe >= 6 && s.rpe <= 10)) continue;
    if (s.at.slice(0, 10) < since) continue;
    const rx = db.prescriptions.find((p) => p.id === s.prescriptionId);
    if (!rx || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") continue;
    const conv = toCompetitionKg(lib, rx.exercise, s.loadKg);
    const lift = (conv?.lift ?? liftOf(rx.exercise)) as ModelLift | null;
    if (!lift || !MODEL_LIFTS.includes(lift)) continue;
    const n = s.reps + 10 - s.rpe;
    if (n > MAX_N) continue;
    out.push({ lift, date: s.at.slice(0, 10), dayId: rx.dayId, rxId: rx.id, setNo: s.setNo, kg: conv ? conv.kg : s.loadKg, reps: s.reps, rpe: s.rpe, n, targetRpe: rx.targetRpe });
  }
  return out;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const slope = (pts: [number, number][]) => {
  if (pts.length < 2) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return sxx ? pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx : null;
};

/**
 * 個人化 RPE 表：每一組用「前後 3 週內最好的 e1RM」當當時的 1RM，算出這組是幾 %。
 * 每個有效次數的 % 以通用表為先驗，個人資料越多越接近自己的數字；最後保證次數越多 % 越低。
 */
function fitTable(obs: Obs[], prior: number[]): { pct: number[]; count: number[]; noise: number } {
  const ref = (o: Obs) => Math.max(...obs.filter((x) => x.lift === o.lift && Math.abs(Date.parse(x.date) - Date.parse(o.date)) <= 21 * 864e5).map((x) => e1rm(x.kg, x.reps, x.rpe) ?? 0));
  const sum = Array(MAX_N + 1).fill(0), count = Array(MAX_N + 1).fill(0);
  const pairs: { n: number; p: number }[] = [];
  for (const o of obs) {
    const R = ref(o);
    if (!(R > 0)) continue;
    const p = o.kg / R;
    if (p < 0.4 || p > 1.05) continue;
    const n = Math.max(1, Math.round(o.n));
    sum[n] += p; count[n] += 1; pairs.push({ n, p });
  }
  const pct: number[] = [];
  for (let n = 1; n <= MAX_N; n++) pct.push((sum[n] + PRIOR_N * prior[n - 1]) / (count[n] + PRIOR_N));
  pct[0] = 1;
  for (let i = 1; i < pct.length; i++) pct[i] = Math.min(pct[i], pct[i - 1] - 0.005);
  const res = pairs.map(({ n, p }) => Math.log(p / pct[n - 1]));
  const noise = res.length >= 6 ? Math.max(0.02, Math.sqrt(res.reduce((a, x) => a + x * x, 0) / res.length)) : 0.04;
  return { pct: pct.map(r3), count: count.slice(1), noise: r3(noise) };
}

/** 個人表查 %（有效次數可以是小數，例 RPE 8.5 → 線性內插）。 */
export function pctAt(pct: number[], n: number): number | null {
  if (n < 1 || n > MAX_N) return null;
  const lo = Math.floor(n), hi = Math.ceil(n);
  return lo === hi ? pct[lo - 1] : pct[lo - 1] + (pct[hi - 1] - pct[lo - 1]) * (n - lo);
}

/** 用個人表估 1RM。 */
export function personalE1rm(pct: number[], kg: number, reps: number, rpe: number): number | null {
  const p = pctAt(pct, reps + 10 - rpe);
  return kg > 0 && p ? kg / p : null;
}

/** 用個人表反推：今天 1RM 下，目標次數／RPE 該用多少公斤（取 2.5 kg）。 */
export function loadFor(pct: number[], oneRm: number, reps: number, rpe: number): number | null {
  const p = pctAt(pct, reps + 10 - rpe);
  return p ? Math.round((oneRm * p) / 2.5) * 2.5 : null;
}

/**
 * 今日 1RM（貝氏更新）：
 * 先驗 = 近 3 週各堂最佳個人 e1RM 的加權平均，誤差 = 這段期間的波動（至少 3%）。
 * 今天每記一組（熱身 RPE 6 以上也算），就把那組的估計值依誤差加權合併，資料越多範圍越窄。
 */
function dailyMax(obs: Obs[], pct: number[], noise: number, today: string): DailyMax | null {
  const past = obs.filter((o) => o.date < today && o.date >= addDays(today, -21));
  const byDay = new Map<string, number>();
  for (const o of past) { const est = personalE1rm(pct, o.kg, o.reps, o.rpe); if (est) byDay.set(o.date, Math.max(byDay.get(o.date) ?? 0, est)); }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (!days.length) return null;
  const w = days.map((_, i) => i + 1);
  const prior = days.reduce((a, d, i) => a + d[1] * w[i], 0) / w.reduce((a, b) => a + b, 0);
  const spread = days.length >= 3 ? Math.sqrt(days.reduce((a, d) => a + (d[1] - prior) ** 2, 0) / (days.length - 1)) : 0;
  let mean = prior, varr = Math.max(prior * 0.03, spread) ** 2;
  const priorSd = Math.sqrt(varr);
  const sets = obs.filter((o) => o.date === today).map((o) => ({ kg: o.kg, reps: o.reps, rpe: o.rpe, est: personalE1rm(pct, o.kg, o.reps, o.rpe) ?? 0, n: o.n })).filter((s) => s.est > 0);
  for (const s of sets) {
    const sd = s.est * noise * (1 + 0.08 * (s.n - 1));
    const v = sd * sd;
    mean = (mean / varr + s.est / v) / (1 / varr + 1 / v);
    varr = 1 / (1 / varr + 1 / v);
  }
  return { mean: r1(mean), sd: r1(Math.sqrt(varr)), prior: r1(prior), priorSd: r1(priorSd), sets: sets.map(({ kg, reps, rpe, est }) => ({ kg, reps, rpe, est: r1(est) })) };
}

function fatigue(obs: Obs[], pct: number[]) {
  const groups = new Map<string, Obs[]>();
  for (const o of obs) { const k = `${o.rxId}|${o.kg}`; groups.set(k, [...(groups.get(k) ?? []), o]); }
  const rpeSlopes: number[] = [], drops: number[] = [];
  for (const g of groups.values()) {
    if (g.length < 3) continue;
    g.sort((a, b) => a.setNo - b.setNo);
    const s = slope(g.map((o, i) => [i, o.rpe]));
    if (s !== null) rpeSlopes.push(s);
    const est = g.map((o, i) => [i, personalE1rm(pct, o.kg, o.reps, o.rpe) ?? 0] as [number, number]).filter((p) => p[1] > 0);
    const d = slope(est);
    if (d !== null && est[0][1]) drops.push((-d / est[0][1]) * 100);
  }
  const avg = (xs: number[]) => (xs.length >= 2 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const rs = avg(rpeSlopes), dr = avg(drops);
  return { rpePerSet: rs === null ? null : Math.round(rs * 100) / 100, dropPerSetPct: dr === null ? null : r1(dr) };
}

function weeklyDrift(obs: Obs[], today: string) {
  const since = addDays(weekStart(today), -7 * 7);
  const weeks = new Map<string, number[]>();
  for (const o of obs) if (o.date >= since && o.targetRpe > 0) { const w = weekStart(o.date); weeks.set(w, [...(weeks.get(w) ?? []), o.rpe - o.targetRpe]); }
  const pts = [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([w, xs]) => [(Date.parse(w) - Date.parse(since)) / (7 * 864e5), xs.reduce((a, b) => a + b, 0) / xs.length] as [number, number]);
  if (pts.length < 3) return { rpeDriftPerWeek: null, weeksToDeload: null };
  const s = slope(pts)!;
  const last = pts[pts.length - 1][1];
  return { rpeDriftPerWeek: Math.round(s * 100) / 100, weeksToDeload: s > 0.03 ? Math.max(0, Math.round((1 - last) / s)) : null };
}

/** 每位學員自己的模型：個人 RPE 表、量測誤差、疲勞累積速度、今日 1RM。只看主項（RPE 制）。 */
export function personalModel(db: Database, studentId: string, today: string): PersonalModel {
  const all = collect(db, studentId, addDays(today, -180));
  const custom = db.students?.find((s) => s.id === studentId)?.rpePriors ?? {};
  const lifts: LiftModel[] = [];
  for (const lift of MODEL_LIFTS) {
    const obs = all.filter((o) => o.lift === lift);
    if (!obs.length) continue;
    const set = custom[lift];
    const valid = typeof set === "number" && set >= PRIOR_P5_MIN && set <= PRIOR_P5_MAX;
    const priorP5 = valid ? set : LIFT_PRIOR_P5[lift];
    const prior = priorTable(priorP5);
    const { pct, count, noise } = fitTable(obs.filter((o) => o.date < today), prior);
    lifts.push({
      lift, prior: prior.map(r3), priorP5, priorSource: valid ? "coach" : "default",
      pct, count, noise, samples: obs.length, ...fatigue(obs, pct), ...weeklyDrift(obs, today), today: dailyMax(obs, pct, noise, today),
    });
  }
  return { lifts };
}

/** 用個人 RPE 表算處方重量：次數 × 目標 RPE → %1RM × 今日 1RM，取到 2.5 kg。genericPct 是這一項的起點表。資料不夠回傳 null。 */
export function prescribeKg(m: LiftModel, reps: number, rpe: number): { pct: number; genericPct: number; kg: number; oneRm: number } | null {
  if (!m.today || !(reps >= 1) || !(rpe >= 6 && rpe <= 10)) return null;
  const n = reps + 10 - rpe;
  const p = pctAt(m.pct, n), g = pctAt(m.prior, n);
  if (p === null || g === null) return null;
  return { pct: Math.round(p * 1000) / 10, genericPct: Math.round(g * 1000) / 10, kg: Math.round((p * m.today.mean) / 2.5) * 2.5, oneRm: m.today.mean };
}
