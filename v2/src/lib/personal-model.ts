import { liftOf } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { loadStepFor } from "@/lib/load-step";
import { rpeIsPicked, setDateResolver, targetRpeResolver } from "@/lib/rpe-target";
import {
  defaultGrid, e1rmByTable, gridPct, LIFT_PRIOR_P5, loadByTable, monotoneGrid, priorP5For, priorPct,
  PRIOR_P5_MAX, PRIOR_P5_MIN, TABLE_LIFTS, TABLE_REPS, TABLE_RPES, tableFor, type RpeGrid, type TableLift,
} from "@/lib/rpe-table";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export { LIFT_PRIOR_P5, PRIOR_P5_MAX, PRIOR_P5_MIN, priorPct };
export type ModelLift = TableLift;
export const MODEL_LIFTS: ModelLift[] = TABLE_LIFTS;

/** RPE 8 以上才用來修正個人表、估今日 1RM：RPE 7 以下看的是「最後一下能不能主動加速」，不是還剩幾下。 */
export const MIN_FIT_RPE = 8;
/** 個人資料要多少筆才「蓋過」現在的表（貝氏收縮的先驗強度）。 */
const PRIOR_N = 3;
/** 一格至少幾筆資料才提出修正建議 */
const MIN_CELL_N = 2;
/** 差多少才值得建議修改（1%） */
const MIN_CHANGE = 0.01;

interface Obs { lift: ModelLift; date: string; rxId: string; setNo: number; kg: number; reps: number; rpe: number; targetRpe: number; isTest: boolean }

export interface CellSuggestion { reps: number; rpe: number; current: number; suggested: number; n: number }

export interface LiftModel {
  lift: ModelLift;
  /** 現在用的個人表 [次數 1..10][RPE 6..10]（教練端、學員端共用） */
  grid: RpeGrid;
  /** 表的來源：教練存過（coach）或起點曲線算出來的預設（default） */
  source: "default" | "coach";
  updatedAt: string | null;
  /** 起點曲線算出的預設表（比較用） */
  defaultGrid: RpeGrid;
  /** 起點：RPE 10 做 5 下 = 1RM 的幾 %（0–1） */
  priorP5: number;
  priorSource: "default" | "coach";
  /** 每一格附近有幾筆學員自己點的 RPE 8 以上資料 */
  count: number[][];
  /** 從學員紀錄算出來、跟現在的表差 1% 以上的格子（教練按「套用」才會寫進表） */
  suggestions: CellSuggestion[];
  /** 套用全部建議後的表 */
  suggestedGrid: RpeGrid | null;
  /** 個人量測誤差（相對值，例 0.035 = 3.5%） */
  noise: number;
  /** 學員自己點的主項 RPE 組數 */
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
  /** 這位學員這一項的重量級距（kg） */
  loadStep: number;
}
export interface DailyMax { mean: number; sd: number; prior: number; priorSd: number; sets: { kg: number; reps: number; rpe: number; est: number }[] }
export interface PersonalModel {
  lifts: LiftModel[];
  /** 這位學員沒另外設的動作用的重量級距（kg） */
  defaultLoadStep: number;
}

/** 主項 RPE 制、學員自己點的 RPE、次數 1–10、RPE 6–10 的組，依課表日期歸日。 */
function collect(db: Database, studentId: string, since: string): Obs[] {
  const lib = libraryFor(db, studentId);
  const dateOf = setDateResolver(db);
  const targetOf = targetRpeResolver(db);
  const out: Obs[] = [];
  const rxById = byId(db.prescriptions);
  for (const s of db.sets) {
    if (s.studentId !== studentId || s.substitute || !(s.loadKg > 0) || s.reps < 1 || s.reps > 10 || !(s.rpe >= 6 && s.rpe <= 10)) continue;
    if (!rpeIsPicked(s)) continue;
    const date = dateOf(s);
    if (date < since) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") continue;
    const conv = toCompetitionKg(lib, rx.exercise, s.loadKg);
    const lift = (conv?.lift ?? liftOf(rx.exercise)) as ModelLift | null;
    if (!lift || !MODEL_LIFTS.includes(lift)) continue;
    out.push({ lift, date, rxId: rx.id, setNo: s.setNo, kg: conv ? conv.kg : s.loadKg, reps: s.reps, rpe: s.rpe, targetRpe: s.isWorking ? targetOf(rx, s) : 0, isTest: s.isTest === true });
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
const cellOf = (reps: number, rpe: number) => ({ r: Math.round(reps) - 1, c: Math.round((Math.round(rpe * 2) / 2 - 6) * 2) });

/**
 * 從學員紀錄算出每一格的修正建議。
 * 「當時的 1RM」：前後 3 週內，測試組或 RPE 9 以上、5 下以內的組，用現在的表估出來的最大值
 * （這幾格離 1RM 近，表的誤差最小）；沒有這種組才用 RPE 8 以上的組。不再用通用公式當基準。
 */
function fitSuggestions(obs: Obs[], grid: RpeGrid) {
  const fit = obs.filter((o) => o.rpe >= MIN_FIT_RPE);
  const near = (o: Obs) => fit.filter((x) => Math.abs(Date.parse(x.date) - Date.parse(o.date)) <= 21 * 864e5);
  const ref = (o: Obs) => {
    const pool = near(o);
    const anchors = pool.filter((x) => x.isTest || (x.rpe >= 9 && x.reps <= 5));
    const use = anchors.length ? anchors : pool;
    return Math.max(0, ...use.map((x) => e1rmByTable(grid, x.kg, x.reps, x.rpe) ?? 0));
  };
  const sum = grid.map((row) => row.map(() => 0)), count = grid.map((row) => row.map(() => 0));
  const res: number[] = [];
  for (const o of fit) {
    const R = ref(o);
    if (!(R > 0)) continue;
    const p = o.kg / R;
    if (p < 0.5 || p > 1.05) continue;
    const { r, c } = cellOf(o.reps, o.rpe);
    if (r < 0 || r >= TABLE_REPS.length || c < 0 || c >= TABLE_RPES.length) continue;
    sum[r][c] += p; count[r][c] += 1;
    const g = gridPct(grid, o.reps, o.rpe);
    if (g) res.push(Math.log(p / g));
  }
  const suggestions: CellSuggestion[] = [];
  const next = grid.map((row) => [...row]);
  for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) {
    if (count[r][c] < MIN_CELL_N) continue;
    const s = r3((sum[r][c] + PRIOR_N * grid[r][c]) / (count[r][c] + PRIOR_N));
    if (Math.abs(s - grid[r][c]) < MIN_CHANGE) continue;
    next[r][c] = s;
    suggestions.push({ reps: TABLE_REPS[r], rpe: TABLE_RPES[c], current: grid[r][c], suggested: s, n: count[r][c] });
  }
  const noise = res.length >= 6 ? Math.max(0.02, Math.sqrt(res.reduce((a, x) => a + x * x, 0) / res.length)) : 0.04;
  return { count, suggestions, suggestedGrid: suggestions.length ? monotoneGrid(next) : null, noise: r3(noise) };
}

/**
 * 今日 1RM（貝氏更新）：
 * 先驗 = 近 3 週各堂最佳 e1RM（用個人表、只看 RPE 8 以上）的加權平均，誤差 = 這段期間的波動（至少 3%）。
 * 今天每記一組 RPE 8 以上，就把那組的估計值依誤差加權合併，資料越多範圍越窄。
 */
function dailyMax(obs: Obs[], grid: RpeGrid, noise: number, today: string): DailyMax | null {
  const fit = obs.filter((o) => o.rpe >= MIN_FIT_RPE);
  const past = fit.filter((o) => o.date < today && o.date >= addDays(today, -21));
  const byDay = new Map<string, number>();
  for (const o of past) { const est = e1rmByTable(grid, o.kg, o.reps, o.rpe); if (est) byDay.set(o.date, Math.max(byDay.get(o.date) ?? 0, est)); }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (!days.length) return null;
  const w = days.map((_, i) => i + 1);
  const prior = days.reduce((a, d, i) => a + d[1] * w[i], 0) / w.reduce((a, b) => a + b, 0);
  const spread = days.length >= 3 ? Math.sqrt(days.reduce((a, d) => a + (d[1] - prior) ** 2, 0) / (days.length - 1)) : 0;
  let mean = prior, varr = Math.max(prior * 0.03, spread) ** 2;
  const priorSd = Math.sqrt(varr);
  const sets = fit.filter((o) => o.date === today).map((o) => ({ kg: o.kg, reps: o.reps, rpe: o.rpe, est: e1rmByTable(grid, o.kg, o.reps, o.rpe) ?? 0, n: o.reps + 10 - o.rpe })).filter((s) => s.est > 0);
  for (const s of sets) {
    const sd = s.est * noise * (1 + 0.08 * (s.n - 1));
    const v = sd * sd;
    mean = (mean / varr + s.est / v) / (1 / varr + 1 / v);
    varr = 1 / (1 / varr + 1 / v);
  }
  return { mean: r1(mean), sd: r1(Math.sqrt(varr)), prior: r1(prior), priorSd: r1(priorSd), sets: sets.map(({ kg, reps, rpe, est }) => ({ kg, reps, rpe, est: r1(est) })) };
}

function fatigue(obs: Obs[], grid: RpeGrid) {
  const groups = new Map<string, Obs[]>();
  for (const o of obs) { const k = `${o.rxId}|${o.kg}`; groups.set(k, [...(groups.get(k) ?? []), o]); }
  const rpeSlopes: number[] = [], drops: number[] = [];
  for (const g of groups.values()) {
    if (g.length < 3) continue;
    g.sort((a, b) => a.setNo - b.setNo);
    const s = slope(g.map((o, i) => [i, o.rpe]));
    if (s !== null) rpeSlopes.push(s);
    const est = g.map((o, i) => [i, e1rmByTable(grid, o.kg, o.reps, o.rpe) ?? 0] as [number, number]).filter((p) => p[1] > 0);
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

/** 每位學員自己的模型：個人 RPE 表、修正建議、量測誤差、疲勞累積速度、今日 1RM。只看主項（RPE 制）。三項都會回傳，沒資料也一樣有表。 */
export function personalModel(db: Database, studentId: string, today: string): PersonalModel {
  const all = collect(db, studentId, addDays(today, -180));
  const student = db.students?.find((s) => s.id === studentId);
  const lifts: LiftModel[] = MODEL_LIFTS.map((lift) => {
    const obs = all.filter((o) => o.lift === lift);
    const t = tableFor(student, lift);
    const prior = priorP5For(student, lift);
    const fit = fitSuggestions(obs.filter((o) => o.date < today), t.grid);
    return {
      lift, grid: t.grid, source: t.source, updatedAt: t.updatedAt, defaultGrid: defaultGrid(prior.p5),
      priorP5: prior.p5, priorSource: prior.source,
      count: fit.count, suggestions: fit.suggestions, suggestedGrid: fit.suggestedGrid, noise: fit.noise,
      samples: obs.length, ...fatigue(obs, t.grid), ...weeklyDrift(obs, today), today: dailyMax(obs, t.grid, fit.noise, today),
      loadStep: loadStepFor(student, lift),
    };
  });
  return { lifts, defaultLoadStep: loadStepFor(student, null) };
}

/** 用個人 RPE 表算處方重量：次數 × 目標 RPE → %1RM × 今日 1RM，取到學員的級距。資料不夠回傳 null。 */
export function prescribeKg(m: LiftModel, reps: number, rpe: number): { pct: number; defaultPct: number; kg: number; oneRm: number; step: number } | null {
  if (!m.today || !(reps >= 1) || !(rpe >= 6 && rpe <= 10)) return null;
  const p = gridPct(m.grid, reps, rpe), g = gridPct(m.defaultGrid, reps, rpe);
  const kg = loadByTable(m.grid, m.today.mean, reps, rpe, m.loadStep);
  if (p === null || g === null || kg === null) return null;
  return { pct: Math.round(p * 1000) / 10, defaultPct: Math.round(g * 1000) / 10, kg, oneRm: m.today.mean, step: m.loadStep };
}
