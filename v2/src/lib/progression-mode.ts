import type { Lift } from "@/lib/analytics";
import { liftBlocks, type BlockDetail } from "@/lib/history-insights";
import type { CurveStatus } from "@/lib/progression-curve";
import type { Database } from "@/lib/types";

/**
 * 推進模式評估：不用一般人的固定加重數字，而是用「這位學員自己」過去的週期（含匯入的舊課表）
 * 量出他的恢復輪廓，再配合這個週期 RPE 與相對強度的變化，判斷下週該用哪一種推進：
 *
 * - 單位增益尺度：他過去有進步的週期，頂組每週推進多少（典型／最快）。
 * - 浮動上限：他做得住、而且有進步的每週正式組數；擴容往這個數字靠近，一次加一點。
 * - 個人 TTP：他過去的週期通常第幾週到頂（估計 1RM 最高的那週）。
 * - 相對強度：頂組 ÷ 當週估計 1RM。加重後 RPE 不變＝真的變強；RPE 跟著升＝在用掉儲備。
 *
 * 一次只動一個變數（加重或加組，不同時）。只產生看法，**不會改課表**；教練決定。純函式。
 */

export type ModeKind = "intensity" | "volume" | "hold" | "pivot" | "unknown";

export const MODE_LABEL: Record<ModeKind, string> = {
  intensity: "強度推進",
  volume: "擴容",
  hold: "穩住",
  pivot: "轉換刺激",
  unknown: "資料不足",
};

export interface PersonalProfile {
  /** 拿來算的週期數 */
  blocks: number;
  /** productive：估計 1RM 頂峰比上一個週期高的週期；all：還沒有這種週期，先用所有往上推的週期 */
  basedOn: "productive" | "all" | "none";
  /** 頂組每週推進（%／週）：典型＝中位數、最快＝最大值 */
  span: { typical: number; high: number } | null;
  /** 每週正式組數（同一項，含變化式）：典型＝中位數、最多＝做得住的最多 */
  sets: { typical: number; max: number } | null;
  /** 他過去在週期裡一次加幾組（中位數） */
  setStep: number | null;
  /** 個人 TTP：週期開始後第幾週到頂（中位數） */
  progressWeeks: number | null;
}

export interface ModeInput {
  status: CurveStatus;
  profile: PersonalProfile;
  /** 要排的那一週是這個週期的第幾週；沒有週期就 null */
  cycleWeek: number | null;
  /** 這幾週頂組的推進速度（%／週） */
  recentRatePct: number | null;
  /** 上週這一項的正式組數（算法和週期統計一樣） */
  latestSets: number | null;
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
  /** 擴容時的組數建議 */
  sets: { now: number; target: number; step: number } | null;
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

/** 從週期統計量出個人輪廓（純計算，方便測試）。 */
export function profileOf(blocks: BlockDetail[]): PersonalProfile {
  const productive = blocks.filter((b) => b.gainPct !== null && b.gainPct > 1);
  const upward = blocks.filter((b) => b.ratePct > 0);
  const basedOn: PersonalProfile["basedOn"] = productive.length ? "productive" : upward.length ? "all" : "none";
  const use = productive.length ? productive : upward;
  if (!use.length) return { blocks: 0, basedOn, span: null, sets: null, setStep: null, progressWeeks: null };

  const rates = use.map((b) => b.ratePct).filter((x) => x > 0);
  const spanMid = median(rates);
  const setsMid = median(use.map((b) => b.setsPerWeek));
  const steps = use.flatMap((b) => b.series.slice(1).map((w, i) => w.sets - b.series[i].sets).filter((d) => d > 0));
  const stepMid = median(steps);
  const peaks = use.map((b) => {
    const top = b.series.reduce((best, w) => (w.e1rm > best.e1rm ? w : best), b.series[0]);
    return weeksBetween(b.series[0].week, top.week) + 1;
  });
  const peakMid = median(peaks);
  return {
    blocks: use.length,
    basedOn,
    span: spanMid !== null ? { typical: r1(spanMid), high: r1(Math.max(...rates)) } : null,
    sets: setsMid !== null ? { typical: Math.round(setsMid), max: Math.round(Math.max(...use.map((b) => b.setsPerWeek))) } : null,
    setStep: stepMid !== null ? Math.max(1, Math.round(stepMid)) : null,
    progressWeeks: peakMid !== null ? Math.round(peakMid) : null,
  };
}

/** 這位學員這一項的個人輪廓；不算正在進行的這個週期（還沒練完）。 */
export function personalProfile(db: Database, studentId: string, lift: Lift, excludeCycleId?: string): PersonalProfile {
  return profileOf(liftBlocks(db, studentId, lift).filter((b) => b.cycleId !== excludeCycleId));
}

export function profileText(p: PersonalProfile): string[] {
  if (p.basedOn === "none") return ["還沒有練滿 3 週的週期可以量他的推進輪廓"];
  const from = p.basedOn === "productive" ? `他過去 ${p.blocks} 個有進步的週期` : `他過去 ${p.blocks} 個週期（還沒有確認比前一個週期進步的）`;
  const out = [from];
  if (p.span) out.push(`頂組每週推進 典型 ${signed(p.span.typical)}%、最快 ${signed(p.span.high)}%`);
  if (p.sets) out.push(`每週正式組數 典型 ${p.sets.typical} 組、最多做到 ${p.sets.max} 組`);
  if (p.setStep) out.push(`逐週加組 一次 ${p.setStep} 組`);
  if (p.progressWeeks) out.push(`通常第 ${p.progressWeeks} 週到頂`);
  return out;
}

/** 依這個週期的狀態和他自己的輪廓，決定下週的推進模式。一次只動一個變數。 */
export function decideMode(x: ModeInput): ProgressionMode {
  const { status, profile: p, cycleWeek, recentRatePct, latestSets, warnings, reserveUse } = x;
  const reasons: string[] = [];
  const hold = (why: string): ProgressionMode => ({ kind: "hold", reasons: [...reasons, why], ratePct: 0, sets: null });
  const pivot = (why: string): ProgressionMode => ({ kind: "pivot", reasons: [...reasons, why, "換刺激：次數、變化式或組型擇一，其他先不動"], ratePct: 0, sets: null });

  if (status === "no_data") return { kind: "unknown", reasons: ["上週沒有紀錄"], ratePct: null, sets: null };

  const pastTtp = p.progressWeeks !== null && cycleWeek !== null && cycleWeek > p.progressWeeks;
  if (pastTtp) reasons.push(`下週是這個週期第 ${cycleWeek} 週，他過去通常第 ${p.progressWeeks} 週到頂`);

  if (status === "fatigue") return pastTtp ? pivot("已過他平常到頂的週數，又出現疲勞訊號") : hold("重量沒加、RPE 卻升，先讓他吸收");
  if (status === "over") return hold("頂組超出目標 RPE，相對強度比計畫高，先穩住重量");
  if (warnings >= 2) return hold(`推進後的反應與恢復有 ${warnings} 項警示，這週不加重也不加量`);

  if (status === "stall") {
    if (pastTtp) return pivot("最大強度停了，而且已過他平常到頂的週數");
    if (p.sets && latestSets !== null && latestSets < p.sets.max) {
      const step = p.setStep ?? 1;
      const target = Math.min(p.sets.max, latestSets + step);
      reasons.push(`強度停了但 RPE 沒有超出目標，上週 ${latestSets} 組，他做得住的最多是 ${p.sets.max} 組`);
      reasons.push(p.setStep ? `照他過去的加組幅度，一次加 ${step} 組` : "他過去沒有逐週加組的紀錄，先加最小的一組");
      return { kind: "volume", reasons, ratePct: 0, sets: { now: latestSets, target, step } };
    }
    if (p.sets && latestSets !== null) return pivot(`組數已到他做得住的最多（${p.sets.max} 組），再加量不一定恢復得了`);
    return hold("強度停了，沒有他過去的組數可比；要加量還是換刺激由你決定");
  }

  // room / on_track：強度推進，幅度用他自己的尺度
  if (!p.span) {
    if (recentRatePct !== null && recentRatePct > 0) {
      reasons.push(`沒有過去的週期可比，照這幾週他自己的速度 ${signed(recentRatePct)}%／週`);
      return { kind: "intensity", reasons, ratePct: r1(recentRatePct), sets: null };
    }
    return { kind: "unknown", reasons: [...reasons, "沒有他過去的週期可比，這幾週也還看不出速度；下週加多少由你決定"], ratePct: null, sets: null };
  }
  if (recentRatePct !== null && recentRatePct > p.span.high && status !== "room") {
    return hold(`這幾週頂組 ${signed(recentRatePct)}%／週，比他過去有進步時最快的 ${signed(p.span.high)}% 還快，先穩住讓他吸收`);
  }
  const useHigh = status === "room" && !reserveUse;
  const rate = useHigh ? p.span.high : p.span.typical;
  const from = p.basedOn === "productive" ? "他過去有進步的週期" : "他過去的週期";
  if (status === "room") reasons.push(reserveUse ? `頂組低於目標 RPE，但上週加重後估計 1RM 沒跟上，照${from}的典型幅度 ${signed(rate)}%／週` : `頂組低於目標 RPE，相對強度還有空間，照${from}最快的幅度 ${signed(rate)}%／週`);
  else reasons.push(`頂組在目標 RPE，照${from}的典型幅度 ${signed(rate)}%／週`);
  if (pastTtp) reasons.push("已過他平常到頂的週數，留意下週是否停住");
  return { kind: "intensity", reasons, ratePct: rate, sets: null };
}
