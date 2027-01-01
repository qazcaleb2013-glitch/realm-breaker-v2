import { liftOf, type Lift } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { studentE1rm, type TableLift } from "@/lib/rpe-table";
import type { Database } from "@/lib/types";

/**
 * 歷史分析：把匯入的舊課表和網站上的紀錄接在一起看。
 * 1. 過去紀錄：三大項各次數做過最重的一組（含舊課表），以及估計 1RM 的歷史最佳。
 * 2. 成長曲線：每個月的最佳估計 1RM，從最早的紀錄一路畫到現在。
 * 3. 排課參考：每個週期（舊課表分頁、網站週期）的頻率、組數、頂組次數與進步幅度，
 *    找出這個人過去「進步最多的週期長什麼樣」，以及歷史推進速率（給推進曲線當後備）。
 *
 * 舊課表大多沒記 RPE：沒記的組估 1RM 時當作做到力竭（保留 0 下），所以估計值偏保守。
 * 舊課表的日期是依分頁順序推估的，曲線的月份是大概位置。純函式，不碰儲存。
 */

export const INSIGHT_LIFTS: Lift[] = ["squat", "bench", "deadlift"];
export const BEST_REPS = [1, 2, 3, 5, 8, 10] as const;
/** 一個週期這一項至少要幾週有紀錄才拿來分析 */
const MIN_BLOCK_WEEKS = 3;
/** 歷史推進速率的上限（%／週），避免回到訓練初期的新手速度 */
const MAX_HISTORY_RATE = 5;

export interface LiftBest { reps: number; kg: number; actualReps: number; date: string; fromHistory: boolean }
export interface BestE1rm { kg: number; date: string; fromHistory: boolean; exercise: string; loadKg: number; reps: number }
export interface MonthPoint { month: string; e1rm: number; fromHistory: boolean }
export interface BlockStat {
  cycleId: string;
  name: string;
  fromHistory: boolean;
  startWeek: string;
  /** 這一項有紀錄的週數 */
  weeks: number;
  sessionsPerWeek: number;
  setsPerWeek: number;
  /** 每週頂組的平均次數 */
  topReps: number;
  /** 這個週期最好的估計 1RM */
  peakE1rm: number;
  /** 上一個週期最好的估計 1RM（第一個週期沒有） */
  prevPeakE1rm: number | null;
  /** 頂峰比上一個週期的頂峰多幾 %（第一個週期沒有）。不用週期內前後比，因為週期初的輕重量沒記 RPE 會把 1RM 估低。 */
  gainPct: number | null;
  /** 週期內每週頂組重量的趨勢（%／週），跟推進曲線看的是同一件事 */
  ratePct: number;
}
export interface BlockPattern { blocks: number; sessionsPerWeek: number; setsPerWeek: number; topReps: [number, number]; weeks: number; gainPct: number }
export interface LiftInsight {
  lift: Lift;
  bests: LiftBest[];
  bestE1rm: BestE1rm | null;
  curve: MonthPoint[];
  /** 最近一個月的估計 1RM */
  latestE1rm: number | null;
  blocks: BlockStat[];
  /** 進步最多的那幾個週期的平均樣子 */
  productive: BlockPattern | null;
  /** 停滯或退步的週期的平均樣子 */
  stalled: BlockPattern | null;
  /** 歷史推進速率（各週期中位數，%／週），沒有足夠週期就 null */
  historyRatePct: number | null;
  advice: string[];
}
export interface HistoryInsights { hasHistory: boolean; lifts: LiftInsight[] }

/** 週期裡每一週這一項的樣子（推進模式評估用） */
export interface BlockWeek { week: string; e1rm: number; sets: number; topKg: number }
export type BlockDetail = BlockStat & { series: BlockWeek[] };

export interface Row { lift: Lift; isComp: boolean; date: string; week: string; dayId: string; kg: number; compKg: number; reps: number; e1rm: number | null; fromHistory: boolean; exercise: string }

const r1 = (n: number) => Math.round(n * 10) / 10;
const pct = (a: number, b: number) => r1((a / b - 1) * 100);
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const isHistId = (id: string) => id.startsWith("hist-");
const weeksBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * 86400000));

/** 對數線性回歸的每週變化（%） */
function weeklyRate(points: { x: number; y: number }[]): number | null {
  if (points.length < 2) return null;
  const ys = points.map((p) => Math.log(p.y));
  const mx = avg(points.map((p) => p.x));
  const my = avg(ys);
  let sxx = 0;
  let sxy = 0;
  points.forEach((p, i) => { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (ys[i] - my); });
  return sxx === 0 ? null : r1((Math.exp(sxy / sxx) - 1) * 100);
}

export function rowsOf(db: Database, studentId: string): Row[] {
  const lib = libraryFor(db, studentId);
  // 同一個動作名稱只查一次動作庫／家族（結果與逐組查詢完全相同）
  const convOf = memoCompetitionKg(lib);
  const plainOf = new Map<string, Lift | null>();
  const est = studentE1rm(db, studentId);
  const rx = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));
  const days = new Map(db.days.filter((d) => d.studentId === studentId).map((d) => [d.id, d]));
  const out: Row[] = [];
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute || !(s.loadKg > 0) || !(s.reps >= 1)) continue;
    const p = rx.get(s.prescriptionId);
    const day = p && days.get(p.dayId);
    if (!p || !day) continue;
    const conv = convOf(p.exercise, s.loadKg);
    let plain = plainOf.get(p.exercise);
    if (plain === undefined) { plain = liftOf(p.exercise); plainOf.set(p.exercise, plain); }
    const lift = conv?.lift ?? plain;
    if (!lift || !INSIGHT_LIFTS.includes(lift)) continue;
    const compKg = conv ? conv.kg : s.loadKg;
    // 比賽動作本身（不是變化式）才算進「做過最重的一組」
    const isComp = plain === lift && (!conv || conv.def.ratio === 1);
    const fromHistory = isHistId(day.id);
    // 匯入的舊課表沒填 RPE 存成 0，沿用保守做法（當作 RIR 0 / RPE 10）；網站正式紀錄的 RPE 0 代表低於 4 / 極輕鬆，排除於 e1RM
    const effRpe = fromHistory && s.rpe === 0 ? 10 : s.rpe;
    out.push({
      lift, isComp, date: day.date, week: weekStart(day.date), dayId: day.id, kg: s.loadKg, compKg, reps: s.reps,
      e1rm: s.reps <= 12 && effRpe > 0 ? est.byLift(lift as TableLift, compKg, s.reps, effRpe) : null,
      fromHistory, exercise: p.exercise,
    });
  }
  return out;
}

function bestsOf(rows: Row[]): LiftBest[] {
  const comp = rows.filter((r) => r.isComp);
  const out: LiftBest[] = [];
  for (const n of BEST_REPS) {
    let best: Row | null = null;
    for (const r of comp) if (r.reps >= n && (!best || r.kg > best.kg || (r.kg === best.kg && r.date < best.date))) best = r;
    if (best) out.push({ reps: n, kg: best.kg, actualReps: best.reps, date: best.date, fromHistory: best.fromHistory });
  }
  return out;
}

function blocksOf(db: Database, studentId: string, rows: Row[]): BlockDetail[] {
  const out: BlockDetail[] = [];
  for (const c of db.cycles.filter((x) => x.studentId === studentId)) {
    const end = addDays(c.startWeek, c.weeks * 7 - 1);
    const mine = rows.filter((r) => r.date >= c.startWeek && r.date <= end);
    const byWeek = new Map<string, Row[]>();
    for (const r of mine) (byWeek.get(r.week) ?? byWeek.set(r.week, []).get(r.week)!).push(r);
    const weeks = [...byWeek.keys()].sort();
    const weekly = weeks.map((w) => {
      const list = byWeek.get(w)!;
      const withEst = list.filter((r) => r.e1rm !== null);
      const top = list.reduce((b, r) => (r.compKg > b.compKg ? r : b), list[0]);
      return { week: w, e1rm: withEst.length ? Math.max(...withEst.map((r) => r.e1rm as number)) : null, sets: list.length, days: new Set(list.map((r) => r.dayId)).size, topReps: top.reps, topKg: top.compKg };
    }).filter((w) => w.e1rm !== null) as { week: string; e1rm: number; sets: number; days: number; topReps: number; topKg: number }[];
    if (weekly.length < MIN_BLOCK_WEEKS) continue;
    const peak = Math.max(...weekly.map((w) => w.e1rm));
    out.push({
      cycleId: c.id,
      name: c.name.replace(/^歷史｜/, ""),
      fromHistory: isHistId(c.id),
      startWeek: c.startWeek,
      weeks: weekly.length,
      sessionsPerWeek: r1(avg(weekly.map((w) => w.days))),
      setsPerWeek: r1(avg(weekly.map((w) => w.sets))),
      topReps: r1(avg(weekly.map((w) => w.topReps))),
      peakE1rm: r1(peak),
      prevPeakE1rm: null,
      gainPct: null,
      ratePct: weeklyRate(weekly.map((w) => ({ x: weeksBetween(weekly[0].week, w.week), y: w.topKg }))) ?? 0,
      series: weekly.map((w) => ({ week: w.week, e1rm: w.e1rm, sets: w.sets, topKg: w.topKg })),
    });
  }
  out.sort((a, b) => a.startWeek.localeCompare(b.startWeek));
  out.forEach((b, i) => {
    if (i === 0) return;
    b.prevPeakE1rm = out[i - 1].peakE1rm;
    b.gainPct = pct(b.peakE1rm, out[i - 1].peakE1rm);
  });
  return out;
}

function withoutSeries(b: BlockDetail): BlockStat {
  const out: Partial<BlockDetail> = { ...b };
  delete out.series;
  return out as BlockStat;
}

function patternOf(list: BlockStat[]): BlockPattern | null {
  if (!list.length) return null;
  return {
    blocks: list.length,
    sessionsPerWeek: r1(avg(list.map((b) => b.sessionsPerWeek))),
    setsPerWeek: r1(avg(list.map((b) => b.setsPerWeek))),
    topReps: [Math.round(Math.min(...list.map((b) => b.topReps))), Math.round(Math.max(...list.map((b) => b.topReps)))],
    weeks: Math.round(avg(list.map((b) => b.weeks))),
    gainPct: r1(avg(list.map((b) => b.gainPct ?? 0))),
  };
}

const LABEL: Record<Lift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const repsText = ([a, b]: [number, number]) => (a === b ? `${a} 下` : `${a} 至 ${b} 下`);

function adviceOf(lift: Lift, x: Omit<LiftInsight, "advice">): string[] {
  const out: string[] = [];
  const name = LABEL[lift];
  const best = [...x.blocks].filter((b) => b.gainPct !== null).sort((a, b) => (b.gainPct as number) - (a.gainPct as number))[0];
  if (best && (best.gainPct as number) > 0) {
    out.push(`${name}進步最多的週期是「${best.name}」：每週 ${best.sessionsPerWeek} 次、約 ${best.setsPerWeek} 組正式組，頂組平均 ${best.topReps} 下，練了 ${best.weeks} 週，估計 1RM 頂峰比上一個週期 ${signed(best.gainPct as number)}%。`);
  }
  if (x.productive && x.stalled) {
    const p = x.productive;
    const s = x.stalled;
    const diff = p.setsPerWeek - s.setsPerWeek;
    if (Math.abs(diff) >= 2) {
      out.push(`有進步的週期每週約 ${p.setsPerWeek} 組，停滯的週期約 ${s.setsPerWeek} 組；${diff > 0 ? "量給足的時候進步比較好" : "量少一點反而進步比較好"}。`);
    }
    if (Math.abs(p.sessionsPerWeek - s.sessionsPerWeek) >= 0.5) {
      out.push(`有進步的週期每週練 ${p.sessionsPerWeek} 次，停滯的週期 ${s.sessionsPerWeek} 次。`);
    }
  } else if (x.productive && x.productive.blocks >= 2) {
    const p = x.productive;
    out.push(`有進步的 ${p.blocks} 個週期大多每週 ${p.sessionsPerWeek} 次、約 ${p.setsPerWeek} 組，頂組 ${repsText(p.topReps)}，約 ${p.weeks} 週。`);
  }
  if (x.historyRatePct !== null) {
    out.push(`過去週期的推進速率中位數 ${signed(x.historyRatePct)}%／週，排下個週期時可以當每週加重的參考。`);
  }
  if (x.bestE1rm && x.latestE1rm !== null) {
    const gap = pct(x.latestE1rm, x.bestE1rm.kg);
    if (gap <= -5) out.push(`最近一個月估計 1RM ${x.latestE1rm} kg，比歷史最佳 ${x.bestE1rm.kg} kg 低 ${Math.abs(gap)}%，還有回到原本水準的空間。`);
  }
  return out;
}

export function historyInsights(db: Database, studentId: string): HistoryInsights {
  const rows = rowsOf(db, studentId);
  const lifts: LiftInsight[] = [];
  for (const lift of INSIGHT_LIFTS) {
    const mine = rows.filter((r) => r.lift === lift);
    if (!mine.length) continue;
    const withEst = mine.filter((r) => r.e1rm !== null);
    const top = withEst.reduce<Row | null>((b, r) => (!b || (r.e1rm as number) > (b.e1rm as number) ? r : b), null);
    const months = new Map<string, { e1rm: number; hist: boolean[] }>();
    for (const r of withEst) {
      const m = r.date.slice(0, 7);
      const cur = months.get(m) ?? { e1rm: 0, hist: [] };
      cur.e1rm = Math.max(cur.e1rm, r.e1rm as number);
      cur.hist.push(r.fromHistory);
      months.set(m, cur);
    }
    const curve = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, e1rm: r1(v.e1rm), fromHistory: v.hist.every(Boolean) }));
    const blocks: BlockStat[] = blocksOf(db, studentId, mine).map(withoutSeries);
    const productive = patternOf(blocks.filter((b) => b.gainPct !== null && b.gainPct > 1));
    const stalled = patternOf(blocks.filter((b) => b.gainPct !== null && b.gainPct <= 0));
    const rates = blocks.filter((b) => b.weeks >= 4).map((b) => b.ratePct);
    const med = rates.length >= 2 ? median(rates) : null;
    const base = {
      lift,
      bests: bestsOf(mine),
      bestE1rm: top ? { kg: r1(top.e1rm as number), date: top.date, fromHistory: top.fromHistory, exercise: top.exercise, loadKg: top.kg, reps: top.reps } : null,
      curve,
      latestE1rm: curve.at(-1)?.e1rm ?? null,
      blocks,
      productive,
      stalled,
      historyRatePct: med !== null && med > 0 ? Math.min(MAX_HISTORY_RATE, r1(med)) : null,
    };
    lifts.push({ ...base, advice: adviceOf(lift, base) });
  }
  return { hasHistory: db.days.some((d) => d.studentId === studentId && isHistId(d.id)), lifts };
}

/** 推進曲線用：這一項的歷史推進速率（%／週）。沒有足夠的週期就 null。 */
export function historyRateFor(db: Database, studentId: string, lift: Lift): { ratePct: number; blocks: number } | null {
  const x = historyInsights(db, studentId).lifts.find((l) => l.lift === lift);
  if (!x || x.historyRatePct === null) return null;
  return { ratePct: x.historyRatePct, blocks: x.blocks.filter((b) => b.weeks >= 4).length };
}

/** 推進模式評估用：這一項每個週期（含匯入的舊課表）的統計與每週明細，依時間排序。 */
export function liftBlocks(db: Database, studentId: string, lift: Lift, rows?: Row[]): BlockDetail[] {
  // rows：呼叫端已經算好的 rowsOf(db, studentId)（同一份 db、同一位學員），省得重算
  return blocksOf(db, studentId, (rows ?? rowsOf(db, studentId)).filter((r) => r.lift === lift));
}

/** MAV 推進用：每週這一項「最重那一天」的錨定重量與當天在這個重量做了幾組 */
export interface AnchorWeek { week: string; anchorKg: number; sets: number; fromHistory: boolean }

/**
 * MAV 推進用：只看比賽動作本身。每一天的錨定重量＝當天正式組最常用的重量（一樣多取較重的），
 * 每週取錨定重量最重的那一天，記下那天在這個重量做了幾組（當次的 MAV）。只有一組的那天不算。依時間排序。
 */
export function anchorWeeksOf(db: Database, studentId: string, lift: Lift, until?: string, allRows?: Row[]): AnchorWeek[] {
  const rows = (allRows ?? rowsOf(db, studentId)).filter((r) => r.lift === lift && r.isComp && (!until || r.date <= until));
  const byDay = new Map<string, Row[]>();
  for (const r of rows) (byDay.get(r.dayId) ?? byDay.set(r.dayId, []).get(r.dayId)!).push(r);
  const best = new Map<string, AnchorWeek>();
  for (const list of byDay.values()) {
    const count = new Map<number, number>();
    for (const r of list) count.set(r.compKg, (count.get(r.compKg) ?? 0) + 1);
    const [anchorKg, sets] = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    // 只有一組的那天（測試單次、單獨的頂組）不是錨定重量的擴容
    if (sets < 2) continue;
    const week = list[0].week;
    const cur = best.get(week);
    if (!cur || anchorKg > cur.anchorKg || (anchorKg === cur.anchorKg && sets > cur.sets)) best.set(week, { week, anchorKg, sets, fromHistory: list[0].fromHistory });
  }
  return [...best.values()].sort((a, b) => a.week.localeCompare(b.week));
}
