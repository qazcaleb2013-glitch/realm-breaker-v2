import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { addDays, weekStart } from "@/lib/dates";
import { currentRun, personalProfile } from "@/lib/progression-mode";
import { rpeAccuracy } from "@/lib/rpe-accuracy";
import { advise, EMPTY_REVIEW, parseReview, type AdviceResult, type Review } from "@/lib/strategy-advice";
import type { Database } from "@/lib/types";

/**
 * 學員發展檔案（RB 週期化方法論：單元三、四、五、七、八）。
 *
 * 三層分開：長週期（五大區塊）決定「這段時間練什麼、練多久」；學員畫像（缺口、口令提綱、恢復力）
 * 決定「推多快、能用哪些工具」；短週期工具只是區塊裡的執行手段。
 * 這裡只整理資料與提示，不會改任何課表；教練決定。純函式（除了讀 db）。
 */

export type BlockKind = 1 | 2 | 3 | 4 | 5;

export interface BlockInfo {
  name: string;
  short: string;
  /** 建議時長（週）；null＝沒有固定時長 */
  weeks: [number, number] | null;
  durationText: string;
  logic: string;
  goal: string;
}

export const BLOCKS: Record<BlockKind, BlockInfo> = {
  1: { name: "廣義體能準備（橋接週期）", short: "橋接", weeks: [4, 7], durationText: "30–50 天", logic: "超量恢復", goal: "清空上個峰值週期留下的適應與系統疲勞，脫離力量專項，做能量代謝練習或循環式訓練。" },
  2: { name: "高容量耐受", short: "高容量", weeks: [8, 13], durationText: "2–3 個月", logic: "疲勞-適應雙因素對照", goal: "主項高度集中不換動作，做出最大恢復上限的質變，為區塊 3 鋪路。" },
  3: { name: "綜合力量補強", short: "綜合力量", weeks: null, durationText: "約區塊 2 主項總時長的 6–8 成", logic: "疲勞特異性", goal: "培養綜合力量技術，主項頻率高於區塊 2，可換主項延長進步空間。" },
  4: { name: "基礎力量穩態推進", short: "穩態推進", weeks: null, durationText: "無固定時長", logic: "浮動穩態-應激重構", goal: "把儲備轉成做組穩態的持續推進，能推多久取決於前三階段儲備。" },
  5: { name: "波形疊高有效量", short: "波形疊量", weeks: [4, 8], durationText: "4–8 週", logic: "超級適應／抗逆性", goal: "依上一區塊最高數據設 0.8–1.2 區域總量，把低強度區間的量逐步置換到高強度區間；每組 2–4 次，非疲勞原則。" },
};

export type Gap = "technique" | "volume" | "intensity" | "recovery" | "speed";
export const GAPS: Gap[] = ["technique", "volume", "intensity", "recovery", "speed"];
export const GAP_LABEL: Record<Gap, string> = { technique: "技術", volume: "容量", intensity: "強度", recovery: "恢復", speed: "速度" };

/** 動作學習三階段（單元八） */
export type CueStage = "cognitive" | "cue" | "auto";
export const CUE_LABEL: Record<CueStage, string> = { cognitive: "認知學習", cue: "口令分化", auto: "自動實現" };
export const CUE_LIFTS: Lift[] = ["squat", "bench", "deadlift"];

export interface MacroBlock {
  id: string;
  kind: BlockKind;
  /** 區塊開始的週一 YYYY-MM-DD */
  startWeek: string;
  /** 教練預計的週數 */
  plannedWeeks: number;
  /** 區塊目標（教練寫） */
  goal: string;
  /** 主項清單 */
  mainLifts: string;
  /** 區塊完成判準 */
  criteria: string;
  /** 教練標記完成 */
  done: boolean;
  /** 橋接期間出現痠痛／沉重感：清創失敗 */
  bridgeFailed?: boolean;
}

export interface DevelopmentPlan {
  /** 第幾輪大週期 */
  round: number;
  blocks: MacroBlock[];
  gaps: Gap[];
  primaryGap: Gap | null;
  cue: Partial<Record<Lift, CueStage>>;
  note: string;
  /** 開新週期前的檢核與前提（單元七） */
  review?: Review;
  updatedAt: string;
}
export type PlanBody = Omit<DevelopmentPlan, "updatedAt">;

export const EMPTY_PLAN: PlanBody = { round: 1, blocks: [], gaps: [], primaryGap: null, cue: {}, note: "", review: EMPTY_REVIEW };

const weeksBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * 86400000));
const r1 = (n: number) => Math.round(n * 10) / 10;

/** 區塊結束週（含）的下一週週一 */
export const blockEnd = (b: MacroBlock) => addDays(b.startWeek, b.plannedWeeks * 7);

/** 依區塊 1→5 的標準順序產生路線圖草稿；區塊 3 用區塊 2 的 7 成，區塊 4 先給 8 週。 */
export function standardRoute(startWeek: string, makeId: () => string): MacroBlock[] {
  const lens: Record<BlockKind, number> = { 1: 6, 2: 10, 3: 7, 4: 8, 5: 6 };
  let at = weekStart(startWeek);
  return ([1, 2, 3, 4, 5] as BlockKind[]).map((kind) => {
    const b: MacroBlock = { id: makeId(), kind, startWeek: at, plannedWeeks: lens[kind], goal: "", mainLifts: "", criteria: "", done: false };
    at = addDays(at, lens[kind] * 7);
    return b;
  });
}

export interface Hint { tone: "warn" | "info" | "bad"; text: string }

export interface BlockView extends MacroBlock {
  /** 現在是這個區塊的第幾週；還沒開始或已過＝null */
  weekNo: number | null;
  state: "done" | "now" | "next" | "later" | "overdue";
  hints: Hint[];
}

export interface CeilingRow { lift: Lift; label: string; sets: number; ceiling: number; pct: number; anchorKg: number }

export interface BridgeCheck {
  /** 區塊開始前 4 週，主項正式組的平均每週組數 */
  baselineSets: number | null;
  targetSets: number | null;
  /** 這週到目前為止主項正式組數 */
  thisWeekSets: number;
  /** 這個區塊主項正式組最高 RPE */
  maxRpe: number | null;
  /** 這個區塊每日狀態痠痛 ≥ 4 的天數 */
  soreDays: number;
  hints: Hint[];
}

export interface DevelopmentView {
  plan: DevelopmentPlan | null;
  blocks: BlockView[];
  current: BlockView | null;
  ceilings: CeilingRow[];
  bridge: BridgeCheck | null;
  cueHints: Hint[];
  gapHints: Hint[];
  advice: AdviceResult;
  review: Review;
}

function blockHints(b: MacroBlock, prev: MacroBlock | undefined): Hint[] {
  const info = BLOCKS[b.kind];
  const out: Hint[] = [];
  if (info.weeks && (b.plannedWeeks < info.weeks[0] || b.plannedWeeks > info.weeks[1])) {
    out.push({ tone: "warn", text: `教材建議${info.short} ${info.durationText}（約 ${info.weeks[0]}–${info.weeks[1]} 週），目前排 ${b.plannedWeeks} 週。` });
  }
  if (b.kind === 3 && prev?.kind === 2) {
    const lo = Math.round(prev.plannedWeeks * 0.6), hi = Math.round(prev.plannedWeeks * 0.8);
    if (b.plannedWeeks < lo || b.plannedWeeks > hi) out.push({ tone: "info", text: `綜合力量補強約為區塊 2 的 6–8 成：上一段 ${prev.plannedWeeks} 週 → 建議 ${lo}–${hi} 週。` });
  }
  if (b.kind === 2) out.push({ tone: "info", text: "主項不換變式；其他輔助項容量不超過主項的一半。" });
  if (b.kind === 1 && b.bridgeFailed) out.push({ tone: "bad", text: "已標記清創失敗：建議延長橋接或降低橋接強度。" });
  return out;
}

function mainSetsByWeek(db: Database, studentId: string) {
  const rx = new Map(db.prescriptions.filter((p) => p.studentId === studentId).map((p) => [p.id, p]));
  const days = new Map(db.days.filter((d) => d.studentId === studentId).map((d) => [d.id, d]));
  const rows: { week: string; rpe: number; lift: Lift | null }[] = [];
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute) continue;
    const p = rx.get(s.prescriptionId);
    const d = p && days.get(p.dayId);
    if (!p || !d || !p.isMain) continue;
    rows.push({ week: weekStart(d.date), rpe: s.rpe, lift: liftOf(p.exercise) });
  }
  return rows;
}

export function bridgeCheck(db: Database, studentId: string, block: MacroBlock, today: string): BridgeCheck {
  const rows = mainSetsByWeek(db, studentId);
  const before = new Map<string, number>();
  for (const r of rows) {
    if (r.week < block.startWeek && r.week >= addDays(block.startWeek, -28)) before.set(r.week, (before.get(r.week) ?? 0) + 1);
  }
  const baseline = before.size ? r1([...before.values()].reduce((a, b) => a + b, 0) / before.size) : null;
  const target = baseline === null ? null : Math.round(baseline * 0.5);
  const thisWeek = weekStart(today);
  const end = blockEnd(block);
  const inBlock = rows.filter((r) => r.week >= block.startWeek && r.week < end);
  const thisWeekSets = rows.filter((r) => r.week === thisWeek).length;
  const maxRpe = inBlock.length ? Math.max(...inBlock.map((r) => r.rpe)) : null;
  const soreDays = db.readiness.filter((x) => x.studentId === studentId && x.date >= block.startWeek && x.date < end && x.date <= today && (x.soreness ?? 0) >= 4).length;
  const hints: Hint[] = [
    { tone: "info", text: "橋接不是減載：組數約為上個週期平均的 50%、強度 50–60%、把疲勞壓到 RPE 6 以下，全程不能有「練的壓力」。" },
  ];
  if (target !== null && thisWeekSets > target) hints.push({ tone: "warn", text: `這週主項已 ${thisWeekSets} 組，超過橋接參考的 ${target} 組（上週期平均 ${baseline} 組的一半）。` });
  if (maxRpe !== null && maxRpe >= 6) hints.push({ tone: maxRpe >= 7 ? "bad" : "warn", text: `這個區塊主項最高到 RPE ${maxRpe}；橋接要壓在 RPE 6 以下。` });
  if (soreDays > 0) hints.push({ tone: "bad", text: `橋接期間有 ${soreDays} 天痠痛 ≥ 4：RPE 不到 7 卻出現痠痛、沉重感，代表清創失敗，可考慮標記並延長橋接。` });
  return { baselineSets: baseline, targetSets: target, thisWeekSets, maxRpe, soreDays, hints };
}

export function buildDevelopment(db: Database, studentId: string, today: string): DevelopmentView {
  const s = db.students.find((x) => x.id === studentId);
  const plan = s?.development ?? null;
  const thisWeek = weekStart(today);
  const sorted = [...(plan?.blocks ?? [])].sort((a, b) => a.startWeek.localeCompare(b.startWeek));
  let nextMarked = false;
  const blocks: BlockView[] = sorted.map((b, i) => {
    const end = blockEnd(b);
    let state: BlockView["state"];
    let weekNo: number | null = null;
    if (b.done) state = "done";
    else if (b.startWeek <= thisWeek && thisWeek < end) { state = "now"; weekNo = weeksBetween(b.startWeek, thisWeek) + 1; }
    else if (thisWeek >= end) { state = "overdue"; weekNo = weeksBetween(b.startWeek, thisWeek) + 1; }
    else if (!nextMarked) { state = "next"; nextMarked = true; }
    else state = "later";
    const hints = blockHints(b, sorted[i - 1]);
    if (state === "overdue") hints.unshift({ tone: "warn", text: `已超過預計的 ${b.plannedWeeks} 週（現在第 ${weekNo} 週）：看完成判準，決定標記完成或延長。` });
    return { ...b, weekNo, state, hints };
  });
  const current = blocks.find((b) => b.state === "now") ?? blocks.find((b) => b.state === "overdue") ?? null;

  // 浮動恢復上限：這段同一個錨定重量做到幾組，對照他自己過去擴到幾組才換重量
  const lastWeek = addDays(thisWeek, -7);
  const ceilings: CeilingRow[] = [];
  for (const lift of CUE_LIFTS) {
    const run = currentRun(db, studentId, lift, lastWeek, today) ?? currentRun(db, studentId, lift, thisWeek, today);
    const prof = personalProfile(db, studentId, lift, today);
    if (!run || !prof.mav) continue;
    const sets = run.sets.at(-1) ?? 0;
    ceilings.push({ lift, label: LIFT_LABEL[lift], sets, ceiling: prof.mav.ceiling, pct: Math.round((sets / prof.mav.ceiling) * 100), anchorKg: run.anchorKg });
  }

  const cueHints: Hint[] = [];
  for (const lift of CUE_LIFTS) {
    const c = plan?.cue[lift];
    if (c === "cognitive") cueHints.push({ tone: "warn", text: `${LIFT_LABEL[lift]}還在認知學習：先給口令提綱要求背誦，不排速度類與高頻專項課表。` });
  }
  if (plan && CUE_LIFTS.some((l) => !plan.cue[l])) cueHints.push({ tone: "info", text: "還有主項沒標口令提綱階段。" });

  const gapHints: Hint[] = [];
  if (plan && !plan.primaryGap) gapHints.push({ tone: "info", text: "還沒定主要缺口：選短週期策略前先對準缺口（教練檢核清單第 1 題）。" });
  if (plan?.primaryGap === "volume" && current && (current.kind === 4 || current.kind === 5)) {
    gapHints.push({ tone: "warn", text: "主要缺口是容量，但現在在區塊 4／5：短週期都不負責從零建立容量耐受，可能要回到區塊 2。" });
  }
  if (plan?.primaryGap === "speed" && CUE_LIFTS.some((l) => plan.cue[l] !== "auto")) {
    gapHints.push({ tone: "warn", text: "速度類訓練的前提是技術框架非常穩定，三大項還沒都到自動實現。" });
  }

  const bridge = current?.kind === 1 ? bridgeCheck(db, studentId, current, today) : null;
  const review = plan?.review ?? EMPTY_REVIEW;
  const advice = advise({
    stage: s?.recoveryAssessment?.inputs.stage ?? null,
    primaryGap: plan?.primaryGap ?? null,
    cue: plan?.cue ?? {},
    blockKind: current?.kind ?? null,
    volumeToleranceDone: blocks.some((b) => b.kind === 2 && b.done),
    rpe: rpeAccuracy(db, studentId, today),
    review,
  });
  return { plan, blocks, current, ceilings, bridge, cueHints, gapHints, advice, review };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** 驗證教練送來的發展檔案；回傳錯誤訊息或整理好的資料（不含 updatedAt）。 */
export function parsePlan(raw: unknown, makeId: () => string): { value?: PlanBody; errors: string[] } {
  const errors: string[] = [];
  const b = (raw ?? {}) as Record<string, unknown>;
  const round = Number(b.round ?? 1);
  if (!Number.isInteger(round) || round < 1 || round > 50) errors.push("大週期輪次需為 1–50");
  const blocks: MacroBlock[] = [];
  const list = Array.isArray(b.blocks) ? b.blocks : [];
  if (list.length > 30) errors.push("區塊最多 30 個");
  list.slice(0, 30).forEach((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const kind = Number(o.kind);
    const weeks = Number(o.plannedWeeks);
    const start = typeof o.startWeek === "string" && DATE.test(o.startWeek) ? weekStart(o.startWeek) : null;
    if (![1, 2, 3, 4, 5].includes(kind)) errors.push(`第 ${i + 1} 個區塊種類不對`);
    if (!start) errors.push(`第 ${i + 1} 個區塊開始日期不對`);
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 60) errors.push(`第 ${i + 1} 個區塊週數需為 1–60`);
    blocks.push({
      id: typeof o.id === "string" && o.id ? o.id.slice(0, 40) : makeId(),
      kind: kind as BlockKind,
      startWeek: start ?? "",
      plannedWeeks: weeks,
      goal: text(o.goal, 500),
      mainLifts: text(o.mainLifts, 200),
      criteria: text(o.criteria, 500),
      done: o.done === true,
      ...(kind === 1 && o.bridgeFailed === true ? { bridgeFailed: true } : {}),
    });
  });
  const gaps = Array.isArray(b.gaps) ? [...new Set(b.gaps.filter((g): g is Gap => GAPS.includes(g as Gap)))] : [];
  const primaryGap = GAPS.includes(b.primaryGap as Gap) ? (b.primaryGap as Gap) : null;
  if (primaryGap && !gaps.includes(primaryGap)) gaps.push(primaryGap);
  const cue: Partial<Record<Lift, CueStage>> = {};
  const rc = (b.cue ?? {}) as Record<string, unknown>;
  for (const l of CUE_LIFTS) if (rc[l] === "cognitive" || rc[l] === "cue" || rc[l] === "auto") cue[l] = rc[l] as CueStage;
  if (errors.length) return { errors };
  return { value: { round, blocks, gaps, primaryGap, cue, note: text(b.note, 1000), review: parseReview(b.review) }, errors };
}
