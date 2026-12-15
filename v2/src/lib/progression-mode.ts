import type { Lift } from "@/lib/analytics";
import { anchorWeeksOf, liftBlocks, type AnchorWeek, type BlockDetail } from "@/lib/history-insights";
import type { CurveStatus } from "@/lib/progression-curve";
import type { Database } from "@/lib/types";

/**
 * 推進模式評估（MAV 推進）：不用一般人的固定加重數字。
 *
 * 方法論（巨熊法／主觀響應式訓練）：同一個重量錨定 RPE，每次練到疲勞停止點就停，
 * 當次做到的組數就是那天的 MAV；組數一週一週往上擴，擴到頂才換下一個重量，組數回到起點。
 * 所以預設是「重量不動、擴容」，不是先加重量。
 *
 * 擴到多少才換重量、換多少、組數回到哪裡，都用「這位學員自己」過去的紀錄（含匯入的舊課表）量：
 * - 擴容上限：他過去在同一個重量做到最多幾組才換重量（中位數）。
 * - 換重量幅度：他過去換重量時加了多少 %（典型＝中位數、最多＝最大值）。
 * - 起點組數：換到新重量後第一週做幾組（中位數）。
 * - 個人 TTP：他過去的週期通常第幾週到頂（估計 1RM 最高的那週）。
 * 再配合這個週期的 RPE 與相對強度（頂組 ÷ 當週估計 1RM）判斷能不能換重量。
 *
 * 一次只動一個變數（加組或加重，不同時）。只產生看法，**不會改課表**；教練決定。純函式。
 */

export type ModeKind = "intensity" | "volume" | "hold" | "pivot" | "unknown";

export const MODE_LABEL: Record<ModeKind, string> = {
  intensity: "換重量",
  volume: "擴容",
  hold: "穩住",
  pivot: "轉換刺激",
  unknown: "資料不足",
};

/** 同一個重量：變化在這個 % 以內視為同一個錨定重量 */
const SAME_KG_PCT = 1;
/** 兩週之間隔超過幾週就當成不同的週期，不接成同一段擴容 */
const MAX_GAP_WEEKS = 3;

export interface PersonalProfile {
  /** 他過去完成過幾次「擴容到頂 → 換重量」 */
  expansions: number;
  basedOn: "history" | "none";
  /** 同一個重量的組數：起點（換重量後第一週）與上限（擴到幾組才換重量） */
  mav: { start: number; ceiling: number } | null;
  /** 換重量時加多少（%）：典型＝中位數、最多＝最大值 */
  weightStep: { typical: number; high: number } | null;
  /** 同一個重量裡一週加幾組（中位數） */
  setStep: number | null;
  /** 個人 TTP：週期開始後第幾週到頂（中位數） */
  progressWeeks: number | null;
}

/** 這一項現在在同一個重量上擴容到哪裡 */
export interface CurrentRun {
  anchorKg: number;
  /** 這個重量練了幾週（含上週） */
  weeks: number;
  /** 依時間：每週在這個重量做了幾組 */
  sets: number[];
}

export interface ModeInput {
  status: CurveStatus;
  profile: PersonalProfile;
  /** 要排的那一週是這個週期的第幾週；沒有週期就 null */
  cycleWeek: number | null;
  /** 上週所在的那一段（同一個錨定重量）；上週沒練就 null */
  run: CurrentRun | null;
  /** 推進後的反應與恢復數據的警示數 */
  warnings: number;
  /** 上週加了重量，估計 1RM 卻沒有跟著上去（相對強度升高＝用掉儲備） */
  reserveUse: boolean;
}

export interface ProgressionMode {
  kind: ModeKind;
  reasons: string[];
  /** 頂組下週推進 %；null＝沒有他自己的資料可比，由教練決定 */
  ratePct: number | null;
  /** 組數建議（每次，照錨定 RPE 停）：最少 min 組、最多 max 組；max 為 null＝沒有他自己的上限可參考 */
  sets: { now: number; min: number; max: number | null } | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const weeksBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * 86400000));
const pctOf = (to: number, from: number) => ((to - from) / from) * 100;

/** 把每週的錨定重量切成一段一段：同一個重量、中間沒有斷太久的週，算同一段擴容。 */
export function runsOf(weeks: AnchorWeek[]): AnchorWeek[][] {
  const runs: AnchorWeek[][] = [];
  for (const w of weeks) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && Math.abs(pctOf(w.anchorKg, last.anchorKg)) <= SAME_KG_PCT && weeksBetween(last.week, w.week) <= MAX_GAP_WEEKS) run.push(w);
    else runs.push([w]);
  }
  return runs;
}

/** 從錨定重量的紀錄和週期統計量出個人輪廓（純計算，方便測試）。 */
export function profileOf(weeks: AnchorWeek[], blocks: BlockDetail[]): PersonalProfile {
  const runs = runsOf(weeks);
  const ceilings: number[] = [];
  const starts: number[] = [];
  const steps: number[] = [];
  runs.forEach((run, i) => {
    const next = runs[i + 1];
    if (!next || weeksBetween(run.at(-1)!.week, next[0].week) > MAX_GAP_WEEKS) return;
    const up = pctOf(next[0].anchorKg, run[0].anchorKg);
    if (up <= SAME_KG_PCT) return;
    ceilings.push(Math.max(...run.map((w) => w.sets)));
    starts.push(next[0].sets);
    steps.push(up);
  });
  const setSteps = runs.flatMap((run) => run.slice(1).map((w, i) => w.sets - run[i].sets).filter((d) => d > 0));
  const peaks = blocks.map((b) => {
    const top = b.series.reduce((best, w) => (w.e1rm > best.e1rm ? w : best), b.series[0]);
    return weeksBetween(b.series[0].week, top.week) + 1;
  });
  const ceiling = median(ceilings);
  const start = median(starts);
  const step = median(steps);
  const setStep = median(setSteps);
  const peak = median(peaks);
  return {
    expansions: steps.length,
    basedOn: steps.length ? "history" : "none",
    mav: ceiling !== null && start !== null ? { start: Math.round(start), ceiling: Math.round(ceiling) } : null,
    weightStep: step !== null ? { typical: r1(step), high: r1(Math.max(...steps)) } : null,
    setStep: setStep !== null ? Math.max(1, Math.round(setStep)) : null,
    progressWeeks: peak !== null ? Math.round(peak) : null,
  };
}

/** 這位學員這一項的個人輪廓；到頂週數不算正在進行的這個週期（還沒練完）。 */
export function personalProfile(db: Database, studentId: string, lift: Lift, until: string, excludeCycleId?: string): PersonalProfile {
  return profileOf(anchorWeeksOf(db, studentId, lift, until), liftBlocks(db, studentId, lift).filter((b) => b.cycleId !== excludeCycleId));
}

/** 上週所在的那一段擴容（同一個錨定重量）；上週沒練就 null。 */
export function currentRun(db: Database, studentId: string, lift: Lift, lastWeek: string, until: string): CurrentRun | null {
  const run = runsOf(anchorWeeksOf(db, studentId, lift, until)).at(-1);
  if (!run || run.at(-1)!.week !== lastWeek) return null;
  return { anchorKg: run.at(-1)!.anchorKg, weeks: run.length, sets: run.map((w) => w.sets) };
}

export function profileText(p: PersonalProfile): string[] {
  const out: string[] = [];
  if (p.basedOn === "none") out.push("還沒有「同一個重量擴容到頂再換重量」的紀錄");
  else out.push(`他過去 ${p.expansions} 次換重量`);
  if (p.mav) out.push(`同一個重量從 ${p.mav.start} 組擴到 ${p.mav.ceiling} 組才換`);
  if (p.weightStep) out.push(`換重量 典型 ${signed(p.weightStep.typical)}%、最多 ${signed(p.weightStep.high)}%`);
  if (p.setStep) out.push(`一週加 ${p.setStep} 組`);
  if (p.progressWeeks) out.push(`通常第 ${p.progressWeeks} 週到頂`);
  return out;
}

/** 依這個週期的狀態和他自己的輪廓，決定下週的推進模式。一次只動一個變數。 */
export function decideMode(x: ModeInput): ProgressionMode {
  const { status, profile: p, cycleWeek, run, warnings, reserveUse } = x;
  const reasons: string[] = [];
  const hold = (why: string): ProgressionMode => ({ kind: "hold", reasons: [...reasons, why], ratePct: 0, sets: null });
  const pivot = (why: string): ProgressionMode => ({ kind: "pivot", reasons: [...reasons, why, "換刺激：次數、變化式或組型擇一，其他先不動"], ratePct: 0, sets: null });

  if (status === "no_data") return { kind: "unknown", reasons: ["上週沒有紀錄"], ratePct: null, sets: null };

  const pastTtp = p.progressWeeks !== null && cycleWeek !== null && cycleWeek > p.progressWeeks;
  if (pastTtp) reasons.push(`下週是這個週期第 ${cycleWeek} 週，他過去通常第 ${p.progressWeeks} 週到頂`);

  if (status === "fatigue") return pastTtp ? pivot("已過他平常到頂的週數，又出現疲勞訊號") : hold("重量沒加、RPE 卻升，先讓他吸收");
  if (status === "over") return hold("頂組超出目標 RPE，相對強度比計畫高，重量和組數都先不動");
  if (warnings >= 2) return hold(`推進後的反應與恢復有 ${warnings} 項警示，這週不加組也不加重`);
  if (!run) return { kind: "unknown", reasons: [...reasons, "上週沒有在同一個重量做兩組以上，看不出擴容到哪裡；怎麼推由你決定"], ratePct: null, sets: null };

  const now = run.sets.at(-1)!;

  const s = run.sets;
  if (s.length >= 3 && s[s.length - 1] < s[s.length - 2] && s[s.length - 2] < s[s.length - 3]) {
    const why = `${run.anchorKg} kg 的組數連續兩週變少（${s.slice(-3).join(" → ")} 組）`;
    return pastTtp ? pivot(why) : hold(`${why}，先穩住`);
  }

  const ceiling = p.mav?.ceiling ?? null;
  if (ceiling === null || now < ceiling) {
    const flat = s.length >= 3 && s[s.length - 1] <= s[s.length - 3];
    if (flat) {
      return pastTtp
        ? pivot(`${run.anchorKg} kg 的組數兩週沒有長（停在 ${now} 組），也過了他平常到頂的週數`)
        : hold(`${run.anchorKg} kg 的組數兩週沒有長（停在 ${now} 組）${ceiling !== null ? `，還沒到他過去的 ${ceiling} 組` : ""}，再給一週看看`);
    }
    reasons.push(`${run.anchorKg} kg 練了 ${run.weeks} 週，組數 ${s.join(" → ")}`);
    reasons.push(ceiling !== null ? `他過去同一個重量擴到 ${ceiling} 組才換重量，重量不動、照錨定 RPE 繼續擴容` : "重量不動、照錨定 RPE 繼續擴容；他還沒有換重量的紀錄，擴到幾組換重量由你決定");
    return { kind: "volume", reasons, ratePct: 0, sets: { now, min: now, max: ceiling } };
  }

  // 組數到了他自己的上限：可以換重量，組數回到他平常的起點
  reasons.push(`${run.anchorKg} kg 已擴到 ${now} 組，到了他過去換重量的 ${ceiling} 組`);
  const reset = p.mav ? { now, min: p.mav.start, max: ceiling } : null;
  if (!p.weightStep) return { kind: "intensity", reasons: [...reasons, "他沒有換重量幅度的紀錄，加多少由你決定"], ratePct: null, sets: reset };
  const useHigh = status === "room" && !reserveUse;
  const rate = useHigh ? p.weightStep.high : p.weightStep.typical;
  if (status === "room") reasons.push(reserveUse ? `頂組低於目標 RPE，但上週加重後估計 1RM 沒跟上，換重量用他的典型幅度 ${signed(rate)}%` : `頂組低於目標 RPE，換重量用他做過最多的幅度 ${signed(rate)}%`);
  else reasons.push(`換重量用他的典型幅度 ${signed(rate)}%，組數回到 ${p.mav!.start} 組重新擴`);
  if (pastTtp) reasons.push("已過他平常到頂的週數，留意換重量後是否停住");
  return { kind: "intensity", reasons, ratePct: rate, sets: reset };
}

/** 組數建議的一句話 */
export function setsText(m: ProgressionMode): string | null {
  if (!m.sets) return null;
  const { now, min, max } = m.sets;
  return `${max !== null ? `每次 ${min}～${max} 組` : `每次至少 ${min} 組`}，照錨定 RPE 停（上週 ${now} 組）`;
}

/**
 * 降組調強度（太輕鬆時的另一個選項）：正式組整體都比目標 RPE 低一格以上，
 * 不一定要照 MAV 繼續擴容，也可以把組數降下來、重量調到符合目標 RPE 的位置。
 * 這是「另外一個選項」，預設的推進模式照舊；教練按套用才會改課表。
 *
 * 不用固定數值：
 * - 調多少：用這位學員自己的 RPE 表，從上週頂組（重量×次數@RPE）換算「同次數打到目標 RPE」的重量；
 *   有他換重量的紀錄時，不超過他做過最多的幅度。換算不了就用他的典型換重量幅度；都沒有就加一個級距。
 * - 降幾組：回到他換重量後平常的起點組數；沒有紀錄就少他平常一週加的組數（沒有就 1 組），至少留 2 組。
 */
export interface Concentrate {
  /** 下週頂組建議（比賽動作公斤） */
  loadKg: number;
  ratePct: number;
  /** 組數：上週同一個重量做幾組（不知道就 null）→ 建議幾組；drop＝少幾組（0＝組數已經很少，只調強度） */
  sets: { now: number | null; to: number | null; drop: number };
  reasons: string[];
}

export interface ConcentrateInput {
  status: CurveStatus;
  mode: ProgressionMode;
  profile: PersonalProfile;
  warnings: number;
  /** 上週頂組：重量、次數、RPE、目標 RPE */
  top: { kg: number; reps: number; rpe: number; targetRpe: number };
  /** 上週正式組平均（RPE − 目標）；沒有資料就 null */
  avgRpeGap: number | null;
  /** 上週同一個重量做了幾組（每次）；看不出來就 null */
  nowSets: number | null;
  /** 用他自己的 RPE 表換算：同次數打到目標 RPE 的重量；換算不了就 null */
  rpeTargetKg: number | null;
  /** 這位學員這一項的重量級距 */
  step: number;
}

/** 太輕鬆的門檻：頂組與正式組平均都比目標低這麼多以上 */
export const TOO_EASY_RPE = 1;
/** 至少留幾組 */
const MIN_SETS = 2;

export function decideConcentrate(x: ConcentrateInput): Concentrate | null {
  const { status, mode, profile: p, warnings, top, avgRpeGap, nowSets, rpeTargetKg, step } = x;
  if (status !== "room") return null; // 只有頂組低於目標（而且沒有疲勞、停滯訊號）才算太輕鬆
  if (avgRpeGap !== null && avgRpeGap > -TOO_EASY_RPE) return null; // 只有頂組輕、後面的組不輕 → 照擴容
  if (warnings >= 2) return null;
  if (mode.kind === "intensity") return null; // 已經是換重量＋組數回起點，就是同一件事
  if (!(top.kg > 0)) return null;

  const reasons: string[] = [];
  const gap = r1(top.rpe - top.targetRpe);
  reasons.push(`上週頂組 ${top.kg}×${top.reps} @${top.rpe}，比目標 @${top.targetRpe} 低 ${Math.abs(gap)}${avgRpeGap !== null ? `；正式組平均也低 ${Math.abs(avgRpeGap)}` : ""}，整體太輕鬆`);

  let rate: number | null = null;
  if (rpeTargetKg !== null && rpeTargetKg > top.kg) {
    rate = pctOf(rpeTargetKg, top.kg);
    reasons.push(`用他自己的 RPE 表換算：${top.reps} 下 @${top.targetRpe} 約 ${rpeTargetKg} kg`);
    if (p.weightStep && rate > p.weightStep.high) {
      rate = p.weightStep.high;
      reasons.push(`不超過他做過最多的換重量幅度 ${signed(p.weightStep.high)}%`);
    }
  } else if (p.weightStep) {
    rate = p.weightStep.typical;
    reasons.push(`RPE 表換算不到，用他的典型換重量幅度 ${signed(rate)}%`);
  } else {
    reasons.push("沒有他自己的換算或換重量紀錄，先加一個級距，實際多少由你決定");
  }
  const raw = rate !== null ? top.kg * (1 + rate / 100) : top.kg + step;
  const loadKg = Math.max(Math.round(raw / step) * step, top.kg + step);
  const loadR = Math.round(loadKg * 100) / 100;

  let to: number | null = null;
  if (nowSets !== null) {
    to = p.mav && p.mav.start < nowSets ? p.mav.start : nowSets - (p.setStep ?? 1);
    to = Math.min(nowSets, Math.max(MIN_SETS, to));
  }
  const drop = nowSets !== null && to !== null ? nowSets - to : 1;
  if (nowSets !== null && to !== null) {
    reasons.push(drop > 0
      ? (p.mav && p.mav.start === to ? `組數回到他換重量後平常的 ${to} 組（上週 ${nowSets} 組），再照錨定 RPE 擴` : `組數 ${nowSets} → ${to} 組，再照錨定 RPE 擴`)
      : `組數已經只有 ${nowSets} 組，維持組數、只調強度`);
  } else {
    reasons.push("看不出上週同一個重量做幾組，先少 1 組");
  }
  return { loadKg: loadR, ratePct: r1(pctOf(loadR, top.kg)), sets: { now: nowSets, to, drop }, reasons };
}

/** 降組調強度的一句話 */
export function concentrateText(c: Concentrate): string {
  const sets = c.sets.now !== null && c.sets.to !== null
    ? (c.sets.drop > 0 ? `組數 ${c.sets.now}→${c.sets.to}` : `組數維持 ${c.sets.now}`)
    : "少 1 組";
  return `${sets}、頂組 ${c.loadKg} kg（${signed(c.ratePct)}%）`;
}
