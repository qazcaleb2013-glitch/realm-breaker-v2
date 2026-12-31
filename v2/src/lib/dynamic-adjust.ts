import { liftOf } from "@/lib/analytics";
import { addDays, todayTaipei } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { loadStepFor, roundToStep } from "@/lib/load-step";
import { dayStatus, openingDay } from "@/lib/program";
import { backoffKg } from "@/lib/progression";
import { studentRecords } from "@/lib/records";
import { defaultGrid, e1rmByTable, gridPct, LIFT_PRIOR_P5, tableFor, type RpeGrid, type TableLift } from "@/lib/rpe-table";
import { rpeIsPicked, targetRpeResolver } from "@/lib/rpe-target";
import type { AdjustDecision, Database, Day, Prescription, Readiness, SetLog } from "@/lib/types";

/**
 * 今日動態調整（規則版）。純函式：不寫資料、不呼叫網路，沒有 AI 也完整可用。
 * 三個來源：今天的晨檢（跟自己平常比）、自己過去在類似狀態下的實際表現、今天已記的 RPE。
 * 建議永遠有界限（原計畫 ±10%，且不超過個人估計 1RM 推出的安全上限），只是建議，不改課表。
 */

export const ADJUST = {
  /** 重量最多比原計畫多／少多少 */
  maxChange: 0.1,
  /** 狀態偏低的日子最多加多少 */
  lowDayMaxUp: 0.025,
  /** 輔助項最多減多少 */
  accessoryMaxDown: 0.05,
  /** 安全上限 = 目標次數／RPE 的 %1RM × (1 + margin)，且不超過該次數 RPE 10 */
  safetyMargin: 0.04,
  /** 晨檢基準看前幾天、至少幾筆才算「自己的平常值」 */
  baselineDays: 56,
  minBaseline: 5,
  /** 類似狀態的日子、正常狀態的日子各至少幾天才用個人反應 */
  minHistory: 3,
  /** 狀態分數的門檻（-1～1） */
  veryLow: -0.5,
  low: -0.35,
  slightlyLow: -0.15,
  high: 0.25,
};

export type Level = "low" | "slightly-low" | "normal" | "high";
export type Confidence = "高" | "中" | "低";

export interface AdjustOption {
  id: "plan" | "adjusted" | "drop-set" | "lower-rpe" | "range-low" | "skip-top";
  label: string;
  /** null = 重量自選（課表沒設重量） */
  loadKg: number | null;
  sets: number;
  reps: number;
  targetRpe: number;
  skipTop: boolean;
}

export interface AdjustItem {
  prescriptionId: string;
  exercise: string;
  isMain: boolean;
  original: { loadKg: number | null; sets: number; reps: number; targetRpe: number };
  /** 這次建議的重量適用在哪些組 */
  appliesTo: "all" | "top" | "backoff";
  /** appliesTo 那一段的原計畫重量（回拉組 = Top × 百分比） */
  baseKg: number | null;
  suggested: AdjustOption;
  options: AdjustOption[];
  /** 建議重量相對 baseKg 的百分比 */
  changePct: number;
  reasons: string[];
  confidence: Confidence;
}

export interface Condition {
  /** 0–100，50 = 跟自己平常一樣 */
  score: number;
  level: Level;
  reasons: string[];
  /** 有幾項晨檢數據參與 */
  inputs: number;
}

export interface DynamicPlan {
  dayId: string;
  date: string;
  /** none = 今天沒有晨檢、也沒有記 RPE：照課表，不猜 */
  status: "none" | "unchanged" | "adjusted";
  condition: Condition | null;
  items: AdjustItem[];
  reasons: string[];
  confidence: Confidence;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** 基準用中位數：幾天特別差（或特別好）不會把「平常」帶走。 */
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const kgText = (n: number) => String(r2(n));

// ---------- 今天的狀態分數 ----------

type Metric = "sleepHours" | "hrv" | "restingHr" | "soreness" | "stress" | "mood" | "bodyFeel";
interface MetricRule {
  key: Metric;
  weight: number;
  /** 沒有足夠歷史時的預設基準；null = 沒有基準就不算（HRV、心跳因人差太多） */
  fallback: number | null;
  /** 相對基準的好壞，-1～1 */
  signal: (value: number, base: number) => number;
  text: (value: number, base: number | null) => string;
}

const usual = (base: number | null) => (base === null ? "" : `（平常 ${r1(base)}）`);
const METRICS: MetricRule[] = [
  { key: "sleepHours", weight: 1, fallback: 7, signal: (v, b) => (v - b) / 1.5, text: (v, b) => `睡眠 ${v} 小時${usual(b)}` },
  { key: "hrv", weight: 1, fallback: null, signal: (v, b) => (v - b) / b / 0.15, text: (v, b) => `HRV ${v}${usual(b)}` },
  { key: "restingHr", weight: 0.75, fallback: null, signal: (v, b) => (b - v) / 7, text: (v, b) => `靜態心跳 ${v}${usual(b)}` },
  { key: "soreness", weight: 1, fallback: 2.5, signal: (v, b) => (b - v) / 2, text: (v) => `痠痛 ${v}/5` },
  { key: "stress", weight: 0.75, fallback: 2.5, signal: (v, b) => (b - v) / 2, text: (v) => `壓力 ${v}/5` },
  { key: "mood", weight: 0.5, fallback: 3.5, signal: (v, b) => (v - b) / 2, text: (v) => `心情 ${v}/5` },
  { key: "bodyFeel", weight: 1.5, fallback: 3, signal: (v, b) => (v - b) / 2, text: (v) => `體感 ${v}/5` },
];

interface Score { s: number; inputs: number; baselineRows: number; bad: string[]; good: string[] }

/** 某一天的狀態分數（-1～1），只跟那天以前的自己比。沒有可算的欄位回傳 null。 */
export function conditionScore(rows: Readiness[], date: string): Score | null {
  const row = rows.find((r) => r.date === date);
  if (!row) return null;
  const from = addDays(date, -ADJUST.baselineDays);
  const past = rows.filter((r) => r.date < date && r.date >= from);
  let sum = 0, weights = 0, inputs = 0;
  const bad: string[] = [], good: string[] = [];
  for (const m of METRICS) {
    const v = row[m.key];
    if (typeof v !== "number") continue;
    const hist = past.map((r) => r[m.key]).filter((x): x is number => typeof x === "number");
    const own = hist.length >= ADJUST.minBaseline ? median(hist) : null;
    const base = own ?? m.fallback;
    if (base === null || (m.key === "hrv" && !(base > 0))) continue;
    const sig = clamp(m.signal(v, base), -1, 1);
    sum += sig * m.weight; weights += m.weight; inputs++;
    if (sig <= -0.3) bad.push(m.text(v, own));
    else if (sig >= 0.3) good.push(m.text(v, own));
  }
  if (!weights) return null;
  let s = sum / weights;
  // 自己說體感很差：不讓其他正常的數字把它稀釋掉
  if (row.bodyFeel === 1) s = Math.min(s, ADJUST.low);
  return { s, inputs, baselineRows: past.length, bad, good };
}

const levelOf = (s: number): Level => (s <= ADJUST.low ? "low" : s <= ADJUST.slightlyLow ? "slightly-low" : s >= ADJUST.high ? "high" : "normal");

// ---------- 過去類似狀態下的實際表現 ----------

export interface PersonalResponse {
  /** 類似狀態的日子、正常狀態的日子各幾天 */
  similar: number;
  normal: number;
  /** 類似日子的表現比正常日子高／低多少 %（換算成重量）；資料不夠是 null */
  deltaPct: number | null;
}

/** 那天記錄的實際日期（台北）。晨檢是按實際日期填的，課表日期只是排序用。 */
const loggedOn = (s: Pick<SetLog, "at">): string => {
  const t = new Date(s.at);
  return Number.isNaN(t.getTime()) ? s.at.slice(0, 10) : todayTaipei(t);
};

/**
 * 每個有晨檢的過去訓練日，算一個「表現」分數（單位近似重量 %）：
 * 實際重量比計畫多／少幾 %，減掉 RPE 比目標高的部分（1 RPE ≈ 2.5%），沒做完再扣。
 */
function personalResponse(db: Database, sets: SetLog[], rows: Readiness[], today: string, score: number): PersonalResponse {
  const rx = new Map(db.prescriptions.map((p) => [p.id, p]));
  const targetOf = targetRpeResolver({ sets });
  const days = new Map<string, { perf: number[]; done: Map<string, number> }>();
  for (const s of sets) {
    const p = rx.get(s.prescriptionId);
    if (!p || !p.isMain || (p.effort ?? "rpe") !== "rpe" || !s.isWorking || s.substitute) continue;
    const date = loggedOn(s);
    if (date >= today) continue;
    const day = days.get(date) ?? { perf: [], done: new Map<string, number>() };
    day.done.set(p.id, (day.done.get(p.id) ?? 0) + 1);
    days.set(date, day);
    if (!rpeIsPicked(s) || !(s.rpe > 0)) continue;
    const target = targetOf(p, s);
    // 回拉組的重量本來就比 planned 輕，只看 RPE
    const backoff = p.scheme === "topset" && target !== p.targetRpe;
    const loadPct = !backoff && p.plannedKg > 0 && s.loadKg > 0 ? clamp((s.loadKg / p.plannedKg - 1) * 100, -15, 15) : 0;
    day.perf.push(loadPct - 2.5 * (s.rpe - target));
  }
  const similar: number[] = [], normal: number[] = [];
  for (const [date, d] of days) {
    if (!d.perf.length) continue;
    const c = conditionScore(rows, date);
    if (!c) continue;
    const completion = mean([...d.done].map(([id, n]) => Math.min(1, n / Math.max(1, rx.get(id)!.sets))));
    const perf = mean(d.perf) - (1 - completion) * 5;
    if (Math.abs(c.s) < Math.abs(ADJUST.slightlyLow)) normal.push(perf);
    else if (Math.sign(c.s) === Math.sign(score) && Math.abs(c.s - score) <= 0.3) similar.push(perf);
  }
  const enough = similar.length >= ADJUST.minHistory && normal.length >= ADJUST.minHistory;
  return { similar: similar.length, normal: normal.length, deltaPct: enough ? r1(mean(similar) - mean(normal)) : null };
}

/** 只看晨檢時的重量調整（%）。個人紀錄越多，越照個人反應；太少就用保守預設。 */
function readinessChange(score: number, level: Level, hist: PersonalResponse): number {
  const weight = hist.deltaPct === null ? 0 : hist.similar / (hist.similar + 5);
  if (level === "low" || level === "slightly-low") {
    const fallback = score * 8;
    const own = Math.min(0, hist.deltaPct ?? 0);
    return clamp(fallback * (1 - weight) + own * weight, -10, 0);
  }
  // 狀態好：沒有自己的紀錄證明「狀態好就做得更好」，就不加重
  if (level === "high" && hist.deltaPct !== null && hist.deltaPct > 0) return Math.min(5, hist.deltaPct * (0.5 + weight));
  return 0;
}

// ---------- 個人上限 ----------

interface Limit { grid: RpeGrid; e1rm: number | null }

/** 這個動作目前的估計 1RM（換回這個動作本身的重量）：近 90 天紀錄優先，沒有才用 PR／RM。 */
function limitFor(db: Database, studentId: string, rx: Prescription, sets: SetLog[], today: string, records: ReturnType<typeof studentRecords>): Limit {
  const lib = libraryFor(db, studentId);
  const info = (name: string) => {
    const c = toCompetitionKg(lib, name, 1);
    return c ? { lift: c.lift as TableLift, ratio: c.def.ratio } : { lift: liftOf(name) as TableLift | null, ratio: 1 };
  };
  const me = info(rx.exercise);
  const student = db.students.find((s) => s.id === studentId);
  const grid = me.lift ? tableFor(student, me.lift).grid : defaultGrid(LIFT_PRIOR_P5.squat);
  const byId = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));
  const since = addDays(today, -90);
  const recent: number[] = [];
  for (const s of sets) {
    if (!s.isWorking || s.substitute || !rpeIsPicked(s) || !(s.rpe >= 7) || loggedOn(s) < since) continue;
    const p = byId.get(s.prescriptionId);
    if (!p || (p.effort ?? "rpe") !== "rpe") continue;
    let kg = s.loadKg;
    if (p.exercise !== rx.exercise) {
      const other = info(p.exercise);
      if (!me.lift || other.lift !== me.lift) continue;
      kg = (s.loadKg / other.ratio) * me.ratio;
    }
    const est = e1rmByTable(grid, kg, s.reps, Math.min(10, s.rpe));
    if (est !== null) recent.push(est);
  }
  if (recent.length) return { grid, e1rm: Math.max(...recent) };
  const rms = records.find((r) => r.exercise === rx.exercise)?.rms;
  const fromRecords = rms
    ? Object.entries(rms).flatMap(([n, cell]) => (cell ? [e1rmByTable(grid, cell.kg, Number(n), 10) ?? 0] : []))
    : [];
  const best = Math.max(0, ...fromRecords);
  return { grid, e1rm: best > 0 ? best : null };
}

/** 目標次數／RPE 的安全重量上限；估不出來回傳 null。 */
export function safeMaxKg(limit: Limit, reps: number, rpe: number): number | null {
  if (limit.e1rm === null) return null;
  const at = gridPct(limit.grid, reps, clamp(rpe, 6, 10));
  const top = gridPct(limit.grid, reps, 10);
  return at && top ? limit.e1rm * Math.min(top, at * (1 + ADJUST.safetyMargin)) : null;
}

/**
 * 把想要的重量收進界限並取到級距。
 * 安全上限優先於 −10%：原計畫若遠超過估計能力，建議會降到安全上限（畫面會寫原因）。
 */
export function boundedLoad(wantKg: number, baseKg: number, step: number, bounds: { minKg: number; maxKg: number; safeKg: number | null }): number {
  const safe = bounds.safeKg ?? Infinity;
  const max = Math.min(bounds.maxKg, safe);
  const min = Math.min(bounds.minKg, max);
  const want = clamp(wantKg, min, max);
  // 沒有要改、原計畫也在界限內：原樣保留（即使不在級距上）
  if (Math.abs(want - baseKg) < 1e-6) return baseKg;
  let kg = roundToStep(want, step);
  if (kg > max + 1e-6) kg = r2(Math.floor(max / step + 1e-6) * step);
  if (kg < min - 1e-6) {
    const up = r2(Math.ceil(min / step - 1e-6) * step);
    // 界限內沒有任何級距整數倍（很輕的重量）：原計畫安全就照原計畫
    kg = up <= max + 1e-6 ? up : baseKg <= safe ? baseKg : r2(Math.floor(safe / step + 1e-6) * step);
  }
  return Math.max(0, kg);
}

// ---------- 今天記的 RPE ----------

interface RpeSignal { wantKg: number; gap: number | null; kind: "working" | "warmup"; text: string }

/**
 * 正式組：用個人 RPE 表換算「同樣目標下該用幾公斤」。高 0.5 以上才降，低 1 以上才加，其餘維持剛剛的重量。
 * 熱身組：只在明顯比平常吃力時提醒往下（熱身估 1RM 誤差大，不拿來加重）。
 */
function rpeSignal(todaySets: SetLog[], limit: Limit, baseKg: number, targetReps: number, targetRpe: number, topTargetRpe: number, isBackoffSet: (s: SetLog) => boolean, wantBackoff: boolean): RpeSignal | null {
  const usable = todaySets.filter((s) => rpeIsPicked(s) && !s.substitute && s.loadKg > 0 && s.rpe >= 1).sort((a, b) => a.setNo - b.setNo);
  const working = usable.filter((s) => s.isWorking && isBackoffSet(s) === wantBackoff);
  // Top set 做完、回拉還沒開始：用 Top 的感覺推回拉
  const last = working[working.length - 1] ?? (wantBackoff ? usable.filter((s) => s.isWorking).pop() : undefined);
  if (last) {
    // 只有 Top 的資料時：跟 Top 的目標比，再把同樣比例套到回拉重量
    const fromTop = wantBackoff && !working.length;
    const target = fromTop ? topTargetRpe : targetRpe;
    const gap = r1(last.rpe - target);
    const actual = gridPct(limit.grid, last.reps, clamp(last.rpe, 6, 10));
    const want = gridPct(limit.grid, fromTop ? last.reps : targetReps, clamp(target, 6, 10));
    const onTarget = gap > -1 && gap < 0.5;
    const text = `今天${fromTop ? " Top set " : `第 ${last.setNo} 組 `}${kgText(last.loadKg)} kg × ${last.reps} @${last.rpe}`;
    if (onTarget || !actual || !want) return { wantKg: fromTop ? baseKg : last.loadKg, gap, kind: "working", text: `${text}，跟目標 RPE ${target} 差不多` };
    return { wantKg: (fromTop ? baseKg : last.loadKg) * (want / actual), gap, kind: "working", text: `${text}，比目標 RPE ${target} ${gap > 0 ? "高" : "低"} ${Math.abs(gap)}` };
  }
  const warm = usable.filter((s) => !s.isWorking && s.rpe >= 6).pop();
  if (!warm || limit.e1rm === null) return null;
  const est = e1rmByTable(limit.grid, warm.loadKg, warm.reps, warm.rpe);
  if (est === null) return null;
  const ratio = est / limit.e1rm - 1;
  if (ratio >= -0.03) return null;
  return { wantKg: baseKg * (1 + ratio / 2), gap: null, kind: "warmup", text: `熱身 ${kgText(warm.loadKg)} kg × ${warm.reps} @${warm.rpe} 比平常吃力` };
}

// ---------- 組合 ----------

/**
 * 今天要調整的是哪一堂：今天有記錄的那堂；沒有就是「今天」頁打開的那天（還沒做完才算）。
 */
export function sessionDay(db: Database, studentId: string, today: string): Day | null {
  const open = openingDay(db, studentId, today).day;
  const dayOfRx = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p.dayId]));
  const logged = db.sets
    .filter((s) => s.studentId === studentId && loggedOn(s) === today)
    .sort((a, b) => b.at.localeCompare(a.at));
  for (const s of logged) {
    const day = db.days.find((d) => d.id === dayOfRx.get(s.prescriptionId));
    // 今天補登很久以前的課，不算今天在練那堂
    if (day && (day.id === open?.id || (day.date >= addDays(today, -13) && day.date <= addDays(today, 13)))) return day;
  }
  return open && dayStatus(db, open).status === "todo" ? open : null;
}

const confidenceOf = (points: number): Confidence => (points >= 4 ? "高" : points >= 2 ? "中" : "低");

export function dynamicPlan(db: Database, studentId: string, today: string): DynamicPlan | null {
  const day = sessionDay(db, studentId, today);
  if (!day) return null;
  const rows = db.readiness.filter((r) => r.studentId === studentId);
  const sets = db.sets.filter((s) => s.studentId === studentId);
  const rxs = db.prescriptions.filter((p) => p.dayId === day.id && p.studentId === studentId).sort((a, b) => a.order - b.order);
  const todaySets = sets.filter((s) => loggedOn(s) === today);
  const score = conditionScore(rows, today);
  const hasRpe = todaySets.some((s) => rpeIsPicked(s) && rxs.some((p) => p.id === s.prescriptionId && (p.effort ?? "rpe") === "rpe"));
  const base = { dayId: day.id, date: today };
  if (!score && !hasRpe) {
    return { ...base, status: "none", condition: null, items: [], reasons: ["今天還沒有晨檢或 RPE 紀錄，照課表練"], confidence: "低" };
  }

  const level: Level = score ? levelOf(score.s) : "normal";
  const lowDay = level === "low" || level === "slightly-low";
  const hist: PersonalResponse = score && level !== "normal" ? personalResponse(db, sets, rows, today, score.s) : { similar: 0, normal: 0, deltaPct: null };
  const readyPct = score ? readinessChange(score.s, level, hist) : 0;

  const reasons: string[] = [];
  let condition: Condition | null = null;
  if (score) {
    const facts = lowDay ? score.bad : level === "high" ? score.good : [];
    const head = level === "low" ? "今天狀態明顯低於平常" : level === "slightly-low" ? "今天狀態略低於平常" : level === "high" ? "今天狀態比平常好" : "今天狀態跟平常差不多";
    condition = { score: Math.round(50 + 50 * score.s), level, inputs: score.inputs, reasons: facts };
    reasons.push(facts.length ? `${head}：${facts.join("、")}` : head);
    if (level !== "normal") {
      if (hist.deltaPct !== null) {
        reasons.push(Math.abs(hist.deltaPct) < 1
          ? `過去 ${hist.similar} 天類似狀態，表現跟平常差不多`
          : `過去 ${hist.similar} 天類似狀態，表現平均${hist.deltaPct < 0 ? "低" : "高"} ${Math.abs(hist.deltaPct)}%`);
      } else reasons.push("類似狀態的訓練紀錄還不多，先用保守預設");
    }
  } else reasons.push("今天沒有晨檢，只看今天記的 RPE");

  const records = studentRecords(db, studentId);
  const student = db.students.find((s) => s.id === studentId);
  const lib = libraryFor(db, studentId);
  const items: AdjustItem[] = [];

  for (const rx of rxs) {
    const mine = todaySets.filter((s) => s.prescriptionId === rx.id);
    const working = sets.filter((s) => s.prescriptionId === rx.id && s.isWorking).sort((a, b) => a.setNo - b.setNo);
    const done = working.length;
    if (done >= rx.sets) continue;
    const effortRpe = (rx.effort ?? "rpe") === "rpe";
    const isTop = rx.scheme === "topset" && rx.isMain && rx.sets >= 2;
    const inBackoff = isTop && done >= 1;
    const planned = rx.plannedKg > 0 ? rx.plannedKg : rx.loadMaxKg > 0 ? (rx.loadMinKg + rx.loadMaxKg) / 2 : 0;
    const lift = (toCompetitionKg(lib, rx.exercise, 1)?.lift ?? liftOf(rx.exercise)) as TableLift | null;
    const step = loadStepFor(student, lift);
    const pct = rx.backoffPct ?? 85;
    const baseKg = planned > 0 ? (inBackoff ? backoffKg(working[0].loadKg, pct, step) : planned) : null;
    const targetRpe = inBackoff ? rx.backoffRpe ?? rx.targetRpe : rx.targetRpe;
    const reps = isTop && !inBackoff ? rx.topSetReps ?? rx.reps : rx.reps;
    const limit = limitFor(db, studentId, rx, sets, today, records);
    const safeKg = rx.isMain && effortRpe ? safeMaxKg(limit, reps, targetRpe) : null;

    const rxReasons: string[] = [];
    const firstNo = working[0]?.setNo;
    const signal = rx.isMain && effortRpe && baseKg !== null
      ? rpeSignal(mine, limit, baseKg, reps, targetRpe, rx.targetRpe, (s) => isTop && s.setNo !== firstNo, inBackoff)
      : null;

    let want = baseKg ?? 0;
    const maxUp = lowDay ? ADJUST.lowDayMaxUp : ADJUST.maxChange;
    if (baseKg !== null) {
      if (!rx.isMain) want = baseKg * (1 + Math.min(0, readyPct / 2) / 100);
      else if (signal?.kind === "working") want = signal.wantKg;
      else if (signal) want = Math.min(signal.wantKg, baseKg * (1 + readyPct / 100));
      else want = baseKg * (1 + readyPct / 100);
    }
    if (signal) rxReasons.push(signal.text);

    // 加重不超過教練給的區間上限
    const ceiling = baseKg === null ? 0 : !rx.isMain ? baseKg : Math.min(baseKg * (1 + maxUp), inBackoff || !(rx.loadMaxKg > 0) ? Infinity : Math.max(rx.loadMaxKg, baseKg));
    const bounds = baseKg === null ? null : { minKg: baseKg * (1 - (rx.isMain ? ADJUST.maxChange : ADJUST.accessoryMaxDown)), maxKg: ceiling, safeKg };
    const loadKg = bounds && baseKg !== null ? boundedLoad(want, baseKg, step, bounds) : null;
    const overSafe = safeKg !== null && baseKg !== null && baseKg > safeKg + 1e-6;
    if (overSafe && loadKg !== null && loadKg < baseKg!) rxReasons.push(`原計畫高於目前估計能力的安全上限（約 ${kgText(Math.floor(safeKg))} kg）`);

    const over = signal?.gap ?? 0;
    const veryTired = score !== null && score.s <= ADJUST.veryLow && over > -1;
    const cut = (rx.isMain ? veryTired || over >= 1.5 : level === "low") && rx.sets >= 3 && rx.sets - 1 > done;
    const easeRpe = (lowDay || over >= 1) && targetRpe - 0.5 >= 6 && effortRpe;

    const option = (id: AdjustOption["id"], label: string, patch: Partial<AdjustOption> = {}): AdjustOption => ({ id, label, loadKg, sets: rx.sets, reps, targetRpe, skipTop: false, ...patch });
    const options: AdjustOption[] = [];
    if (!overSafe) options.push(option("plan", "照原課表", { loadKg: baseKg }));
    const changed = loadKg !== null && baseKg !== null && Math.abs(loadKg - baseKg) > 1e-6;
    if (changed) options.push(option("adjusted", loadKg! < baseKg! ? "降一點重量" : "加一點重量"));
    if (cut) options.push(option("drop-set", "少做 1 組", { sets: rx.sets - 1 }));
    if (easeRpe) options.push(option("lower-rpe", "目標 RPE 降 0.5", { targetRpe: targetRpe - 0.5 }));
    if (lowDay && rx.isMain && !inBackoff && bounds && baseKg !== null && rx.loadMinKg > 0 && rx.loadMinKg < baseKg
      && rx.loadMinKg >= bounds.minKg - 1e-6 && rx.loadMinKg <= (safeKg ?? Infinity)) {
      options.push(option("range-low", "選區間下限", { loadKg: rx.loadMinKg }));
    }
    if (isTop && !inBackoff && baseKg !== null && loadKg !== null && (level === "low" || over >= 1)) {
      // 跳過 Top set：直接做回拉組，重量是建議 Top 重量 × 回拉百分比
      options.push(option("skip-top", "跳過 Top set，直接做回拉組", {
        loadKg: backoffKg(Math.min(loadKg, baseKg), pct, step), sets: rx.sets - 1, reps: rx.reps, targetRpe: rx.backoffRpe ?? rx.targetRpe, skipTop: true,
      }));
    }
    if (!options.length) options.push(option("adjusted", "建議重量"));

    const pick = (id: AdjustOption["id"]) => options.find((o) => o.id === id);
    // 輔助項預設只調重量，少做一組留給教練自己選
    const suggested = (rx.isMain ? pick("drop-set") : undefined) ?? pick("adjusted") ?? (lowDay ? pick("lower-rpe") : undefined) ?? pick("plan") ?? options[0];
    const changePct = suggested.loadKg !== null && baseKg ? r1((suggested.loadKg / baseKg - 1) * 100) : 0;
    // 輔助項只有真的要改才列出來
    if (!rx.isMain && suggested.id === "plan") continue;

    let points = 0;
    if (score && score.baselineRows >= ADJUST.minBaseline) points++;
    if (score && score.inputs >= 3) points++;
    if (hist.deltaPct !== null) points++;
    if (signal) points += signal.kind === "working" ? 2 : 1;
    if (limit.e1rm !== null) points++;

    items.push({
      prescriptionId: rx.id, exercise: rx.exercise, isMain: rx.isMain,
      original: { loadKg: planned > 0 ? planned : null, sets: rx.sets, reps: isTop ? rx.topSetReps ?? rx.reps : rx.reps, targetRpe: rx.targetRpe },
      appliesTo: isTop ? (inBackoff ? "backoff" : "top") : "all",
      baseKg, suggested, options, changePct, reasons: rxReasons, confidence: confidenceOf(rx.isMain ? points : Math.min(points, 3)),
    });
  }

  const adjusted = items.some((i) => i.suggested.id !== "plan" && (i.changePct !== 0 || i.suggested.sets !== i.original.sets || i.suggested.id === "lower-rpe"));
  const main = items.filter((i) => i.isMain);
  const overall: Confidence = main.some((i) => i.confidence === "高") ? "高" : main.some((i) => i.confidence === "中") ? "中" : "低";
  return { ...base, status: adjusted ? "adjusted" : "unchanged", condition, items, reasons, confidence: overall };
}

/** 今天還有效的教練決定（課表在決定之後改過就作廢）。 */
export function decisionsFor(db: Database, studentId: string, dayId: string, today: string): AdjustDecision[] {
  return (db.adjustDecisions ?? []).filter((d) => {
    if (d.studentId !== studentId || d.dayId !== dayId || d.date !== today) return false;
    const rx = db.prescriptions.find((p) => p.id === d.prescriptionId);
    return !!rx && rx.plannedKg === d.basePlannedKg && rx.sets === d.baseSets;
  });
}
