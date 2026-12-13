/**
 * 可解釋規則引擎，版本 v0.4。
 * 純函式：不讀寫檔案、不呼叫網路。所有調整都要能追溯到規則 ID。
 *
 * v0.4：
 * - 準備度只紀錄，不改變當日或下一堂重量（不再套 R-READY-01）
 * - 處方是重量區間。建議起手可落在區間中段，實際重量可在區間內自選
 * - volumeMode anchored：組數固定為 defaultSets，不加組
 * - volumeMode capacity：defaultSets 為最少組數；完成後若 RPE 仍低於目標，可加到 maxExtraSets
 * - R-SD-UNDERSHOOT：第 1 個正式組 RPE ≤ 目標 − 1.0 → 後續組 +3%，不超過區間上限
 * - R-SD-OVERSHOOT：主項第 1 個正式組 RPE > 目標 → 後續組 −3%
 * - 規則 B 之後只受 R-D2CAP 截斷
 *
 * 沿用：
 * - R-SD-STOP：組號小於預設組數、且 RPE 已達目標 → 建議停掉剩餘組
 * - R-3MRS：品質 > 次數 > 重量；品質不合格即結束該組；不作主項加重依據
 * - 規則 B：先過重（維持）→ 達上限且組數超過預設（+5%）→ 其餘完成（+2.5%）
 * - R-D2CAP：技術／D2 日該主項 RPE ≥ 8 → 週進階上限 2.5%
 * - 建議重量四捨五入到 1.25 kg
 * - 規則 B 的基準重量用本堂最重的正式組，避免當日 −3% 被當成下堂降重
 */

export const RULE_VERSION = "v0.4";
export const PLATE_INCREMENT_KG = 1.25;

export type RuleId =
  | "R-SD-OVERSHOOT"
  | "R-SD-UNDERSHOOT"
  | "R-SD-STOP"
  | "R-ACC-RANGE"
  | "R-3MRS"
  | "R-B-HOLD"
  | "R-B-PLUS5"
  | "R-B-PLUS2.5"
  | "R-D2CAP";

export type Scheme = "standard" | "3mrs";
/** anchored：組數固定。capacity：可加到上限。unlimited：無限加組（GTG），不自動建議加組。 */
export type VolumeMode = "anchored" | "capacity" | "unlimited";
export type AdjustmentScope = "same_day" | "next_session";
export type Scalar = number | string | boolean | null;

export interface PrescriptionInput {
  id: string;
  exercise: string;
  isMainLift: boolean;
  defaultSets: number;
  reps: number;
  loadRangeMinKg: number;
  loadRangeMaxKg: number;
  maxExtraSets: number;
  /** anchored：組數固定。capacity：defaultSets 為最少組數，可加到 maxExtraSets。 */
  volumeMode: VolumeMode;
  scheme: Scheme;
  targetRpe: number;
  /** 區間內的建議起手重量，不是唯一允許的重量。 */
  plannedLoadKg: number;
}

export interface SetInput {
  setNo: number;
  isWorkingSet: boolean;
  loadKg: number;
  reps: number;
  rpe: number;
  qualityOk: boolean | null;
}

export interface EvaluateInput {
  prescription: PrescriptionInput;
  sets: SetInput[];
  readinessAvg: number | null;
  previousLoadKg: number | null;
  isD2Day: boolean;
  acceptedEarlyStop: boolean;
  plateIncrementKg?: number;
}

export interface AdjustmentDraft {
  ruleId: RuleId;
  relatedRuleIds: RuleId[];
  scope: AdjustmentScope;
  explanation: string;
  inputs: Record<string, Scalar>;
  before: Record<string, Scalar>;
  after: Record<string, Scalar>;
  loadDeltaPct: number | null;
  suggestedLoadKg: number | null;
  stopRemainingSets: boolean;
  extraSetsAllowed: number;
}

export function averageScores(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((total, value) => total + value, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

/** 以千分之一公斤做百分比，避免 1.05 這類二進位小數漂移。 */
export function applyPercentKg(kg: number, deltaPct: number): number {
  const base = Math.round(kg * 1000);
  const factor = Math.round(1000 + deltaPct * 10);
  return Math.round((base * factor) / 1000) / 1000;
}

export function roundToPlateKg(
  kg: number,
  increment = PLATE_INCREMENT_KG,
): number {
  const inc = Math.round(increment * 1000);
  const value = Math.round(kg * 1000);
  const steps = Math.round(value / inc);
  return (steps * inc) / 1000;
}

function formatKg(kg: number): string {
  const rounded = Math.round(kg * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function workingSets(sets: SetInput[]): SetInput[] {
  return sets
    .filter((set) => set.isWorkingSet)
    .sort((a, b) => a.setNo - b.setNo);
}

function withRuleIds(text: string, ids: RuleId[]): string {
  return `${text}（${ids.join("、")}）`;
}

function emptyAction(): Pick<
  AdjustmentDraft,
  "loadDeltaPct" | "suggestedLoadKg" | "stopRemainingSets" | "extraSetsAllowed"
> {
  return {
    loadDeltaPct: null,
    suggestedLoadKg: null,
    stopRemainingSets: false,
    extraSetsAllowed: 0,
  };
}

/** 四捨五入後若超過區間上限，退到不超過上限的級距。 */
export function clampToRangeMaxKg(
  kg: number,
  maxKg: number,
  increment = PLATE_INCREMENT_KG,
): number {
  const rounded = roundToPlateKg(kg, increment);
  if (rounded <= maxKg) return rounded;
  const inc = Math.round(increment * 1000);
  const maxMg = Math.round(maxKg * 1000);
  const steps = Math.floor(maxMg / inc);
  return (steps * inc) / 1000;
}

function evaluateOvershoot(
  input: EvaluateInput,
  increment: number,
): AdjustmentDraft | null {
  if (!input.prescription.isMainLift) return null;
  const first = workingSets(input.sets)[0];
  // 0 kg（自體重輔助項）算百分比建議沒有意義，不產生建議重量
  if (!first || !(first.loadKg > 0) || !(first.rpe > input.prescription.targetRpe)) return null;
  const reduced = applyPercentKg(first.loadKg, -3);
  const suggested = roundToPlateKg(reduced, increment);
  return {
    ruleId: "R-SD-OVERSHOOT",
    relatedRuleIds: [],
    scope: "same_day",
    explanation: withRuleIds(
      `主項第 1 個正式組（第 ${first.setNo} 組）RPE ${formatKg(first.rpe)} 高於目標 ${formatKg(input.prescription.targetRpe)}。後續組自 ${formatKg(first.loadKg)} kg 減少 3%，依 ${formatKg(increment)} kg 級距為 ${formatKg(suggested)} kg。`,
      ["R-SD-OVERSHOOT"],
    ),
    inputs: {
      setNo: first.setNo,
      loadKg: first.loadKg,
      rpe: first.rpe,
      targetRpe: input.prescription.targetRpe,
    },
    before: { loadKg: first.loadKg },
    after: { suggestedLoadKg: suggested },
    ...emptyAction(),
    loadDeltaPct: -3,
    suggestedLoadKg: suggested,
  };
}

function evaluateUndershoot(
  input: EvaluateInput,
  increment: number,
): AdjustmentDraft | null {
  const rx = input.prescription;
  const first = workingSets(input.sets)[0];
  // 0 kg（自體重輔助項，例如無負重引體）+3% 仍是 0，不產生誤導的建議重量
  if (!first || !(first.loadKg > 0) || !(first.rpe <= rx.targetRpe - 1)) return null;
  const increased = applyPercentKg(first.loadKg, 3);
  const suggested = clampToRangeMaxKg(increased, rx.loadRangeMaxKg, increment);
  const capped = suggested < roundToPlateKg(increased, increment);
  return {
    ruleId: "R-SD-UNDERSHOOT",
    relatedRuleIds: [],
    scope: "same_day",
    explanation: withRuleIds(
      capped
        ? `第 1 個正式組（第 ${first.setNo} 組）RPE ${formatKg(first.rpe)} 低於目標 ${formatKg(rx.targetRpe)} 達 1.0。增加 3% 會超過區間上限，後續組不超過 ${formatKg(suggested)} kg。`
        : `第 1 個正式組（第 ${first.setNo} 組）RPE ${formatKg(first.rpe)} 低於目標 ${formatKg(rx.targetRpe)} 達 1.0。後續組自 ${formatKg(first.loadKg)} kg 增加 3%，依 ${formatKg(increment)} kg 級距為 ${formatKg(suggested)} kg，不超過區間上限 ${formatKg(rx.loadRangeMaxKg)} kg。`,
      ["R-SD-UNDERSHOOT"],
    ),
    inputs: {
      setNo: first.setNo,
      loadKg: first.loadKg,
      rpe: first.rpe,
      targetRpe: rx.targetRpe,
      loadRangeMaxKg: rx.loadRangeMaxKg,
    },
    before: { loadKg: first.loadKg },
    after: { suggestedLoadKg: suggested },
    ...emptyAction(),
    loadDeltaPct: 3,
    suggestedLoadKg: suggested,
  };
}

function evaluateStop(input: EvaluateInput): AdjustmentDraft | null {
  const rx = input.prescription;
  // 只看正式組：熱身組 RPE 再高也不觸發停止（第幾組也只數正式組）
  const ordered = [...input.sets].filter((set) => set.isWorkingSet).sort((a, b) => a.setNo - b.setNo);
  const firstWorking = ordered[0];
  const hitIdx = ordered.findIndex((set, i) => {
    if (i + 1 >= rx.defaultSets) return false;
    if (set.rpe < rx.targetRpe) return false;
    const overshootOwnsThisSet =
      rx.isMainLift &&
      firstWorking !== undefined &&
      set.setNo === firstWorking.setNo &&
      set.isWorkingSet &&
      set.rpe > rx.targetRpe;
    return !overshootOwnsThisSet;
  });
  if (hitIdx < 0) return null;
  const hit = { ...ordered[hitIdx], setNo: hitIdx + 1 };
  return {
    ruleId: "R-SD-STOP",
    relatedRuleIds: [],
    scope: "same_day",
    explanation: withRuleIds(
      `第 ${hit.setNo} 組 RPE ${formatKg(hit.rpe)} 已達或超過目標 ${formatKg(rx.targetRpe)}，早於預設的第 ${rx.defaultSets} 組。建議停止此動作剩餘組數，不再加重。`,
      ["R-SD-STOP"],
    ),
    inputs: {
      setNo: hit.setNo,
      rpe: hit.rpe,
      targetRpe: rx.targetRpe,
      defaultSets: rx.defaultSets,
    },
    before: { remainingSets: rx.defaultSets - hit.setNo },
    after: { stopRemainingSets: true },
    ...emptyAction(),
    stopRemainingSets: true,
  };
}

function evaluateAccessoryRange(input: EvaluateInput): AdjustmentDraft | null {
  const rx = input.prescription;
  if (rx.volumeMode !== "capacity" || rx.scheme !== "standard" || rx.maxExtraSets <= 0) {
    return null;
  }
  const working = workingSets(input.sets);
  const last = working[working.length - 1];
  if (!last || working.length < rx.defaultSets) return null;
  const extraDone = working.length - rx.defaultSets;
  const remaining = rx.maxExtraSets - extraDone;
  if (remaining <= 0) return null;
  if (!(last.rpe < rx.targetRpe)) return null;
  return {
    ruleId: "R-ACC-RANGE",
    relatedRuleIds: [],
    scope: "same_day",
    explanation: withRuleIds(
      `容量課已完成最少 ${rx.defaultSets} 組，最後正式組 RPE ${formatKg(last.rpe)} 仍低於目標 ${formatKg(rx.targetRpe)}。可再加 ${remaining} 組。`,
      ["R-ACC-RANGE"],
    ),
    inputs: {
      lastLoadKg: last.loadKg,
      lastRpe: last.rpe,
      loadRangeMaxKg: rx.loadRangeMaxKg,
      targetRpe: rx.targetRpe,
      completedWorkingSets: working.length,
      defaultSets: rx.defaultSets,
      volumeMode: rx.volumeMode,
    },
    before: { extraSetsAllowed: 0 },
    after: { extraSetsAllowed: remaining },
    ...emptyAction(),
    extraSetsAllowed: remaining,
  };
}

function evaluateThreeMrs(input: EvaluateInput): AdjustmentDraft | null {
  if (input.prescription.scheme !== "3mrs") return null;
  const failed = [...input.sets]
    .sort((a, b) => a.setNo - b.setNo)
    .find((set) => set.qualityOk === false);
  if (!failed) return null;
  const stop = failed.setNo < input.prescription.defaultSets;
  return {
    ruleId: "R-3MRS",
    relatedRuleIds: [],
    scope: "same_day",
    explanation: withRuleIds(
      stop
        ? `第 ${failed.setNo} 組動作品質不合格。3mrs 先看品質，再看次數，最後才看重量；該組結束，並建議停止剩餘組數。這不作為主項加重依據。`
        : `第 ${failed.setNo} 組動作品質不合格。3mrs 先看品質；該組結束。這不作為主項加重依據。`,
      ["R-3MRS"],
    ),
    inputs: {
      setNo: failed.setNo,
      qualityOk: false,
      reps: failed.reps,
      loadKg: failed.loadKg,
    },
    before: { qualityOk: false },
    after: { stopRemainingSets: stop },
    ...emptyAction(),
    stopRemainingSets: stop,
  };
}

function repsDropped(sets: SetInput[]): boolean {
  return sets.some((set, index) => index > 0 && set.reps < sets[index - 1].reps);
}

function evaluateProgression(
  input: EvaluateInput,
  increment: number,
): AdjustmentDraft | null {
  const working = workingSets(input.sets);
  if (working.length === 0) return null;

  const rx = input.prescription;
  const last = working[working.length - 1];
  const sessionComplete =
    working.length >= rx.defaultSets || input.acceptedEarlyStop;
  const missedReps = working.some((set) => set.reps < rx.reps);
  const overweightRpe = last.rpe >= rx.targetRpe + 1;
  const atRangeMax = last.loadKg >= rx.loadRangeMaxKg;
  const didExtraSets = working.length > rx.defaultSets;
  const baseLoad = Math.max(...working.map((set) => set.loadKg));
  // 全部 0 kg（自體重輔助項）：百分比進階算不出建議重量，不產生建議（停止／加組規則照常）
  if (!(baseLoad > 0)) return null;

  let rawRuleId: RuleId = "R-B-PLUS2.5";
  let rawDelta: 0 | 2.5 | 5 = 2.5;
  let reason: string;

  if (!sessionComplete) {
    rawRuleId = "R-B-HOLD";
    rawDelta = 0;
    reason = `未完成訓練：正式組 ${working.length} 組，少於預設 ${rx.defaultSets} 組，也尚未採用提前停組，所以不進階。`;
  } else if (overweightRpe || missedReps) {
    rawRuleId = "R-B-HOLD";
    rawDelta = 0;
    const parts: string[] = [];
    if (overweightRpe) {
      parts.push(
        `最後正式組 RPE ${formatKg(last.rpe)} ≥ 目標 ${formatKg(rx.targetRpe)}＋1`,
      );
    }
    if (missedReps) {
      parts.push(`有正式組次數少於處方 ${rx.reps} 次`);
    }
    reason = `過重（${parts.join("，")}）。下一堂維持原重量，此規則不自動降重。`;
  } else if (atRangeMax && didExtraSets) {
    rawRuleId = "R-B-PLUS5";
    rawDelta = 5;
    reason = `最後正式組 ${formatKg(last.loadKg)} kg ≥ 區間上限 ${formatKg(rx.loadRangeMaxKg)} kg，且完成 ${working.length} 組 > 預設 ${rx.defaultSets} 組。`;
  } else {
    rawRuleId = "R-B-PLUS2.5";
    rawDelta = 2.5;
    reason =
      "已完成訓練，但沒有同時達成「最後正式組達區間上限」與「完成組數多於預設組數」。";
  }

  let applied: number = rawDelta;
  const related: RuleId[] = [];
  const qualityFail = working.some((set) => set.qualityOk === false);
  const dropped = repsDropped(working);
  if (rx.scheme === "3mrs" && (qualityFail || dropped) && applied > 0) {
    applied = 0;
    related.push("R-3MRS");
    reason += qualityFail
      ? "動作品質不合格，不加重。"
      : "次數下降，不觸發加重。";
  }

  const d2Active =
    rx.isMainLift && input.isD2Day && working.some((set) => set.rpe >= 8);
  if (d2Active && applied > 2.5) {
    applied = 2.5;
    related.push("R-D2CAP");
    reason +=
      "技術／D2 日此主項有正式組 RPE ≥ 8，週進階上限 2.5%，+5% 截斷為 +2.5%。";
  }

  const suggested = roundToPlateKg(
    applyPercentKg(baseLoad, applied),
    increment,
  );
  const appliedText =
    applied === 0 ? "維持" : `+${formatKg(applied)}%`;
  const rawText = rawDelta === 0 ? "維持" : `+${formatKg(rawDelta)}%`;
  const outcome =
    applied === rawDelta
      ? `下一堂${appliedText}，建議 ${formatKg(suggested)} kg。`
      : `原判定${rawText}，截斷後為${appliedText}，建議 ${formatKg(suggested)} kg。`;

  return {
    ruleId: rawRuleId,
    relatedRuleIds: related,
    scope: "next_session",
    explanation: withRuleIds(
      `${reason}${outcome}基準重量 ${formatKg(baseLoad)} kg。`,
      [rawRuleId, ...related],
    ),
    inputs: {
      lastLoadKg: last.loadKg,
      lastRpe: last.rpe,
      lastReps: last.reps,
      targetRpe: rx.targetRpe,
      prescribedReps: rx.reps,
      loadRangeMaxKg: rx.loadRangeMaxKg,
      completedWorkingSets: working.length,
      defaultSets: rx.defaultSets,
      rawDeltaPct: rawDelta,
      appliedDeltaPct: applied,
      d2CapActive: d2Active,
      baseLoadKg: baseLoad,
      sessionComplete,
    },
    before: { loadKg: baseLoad, deltaPct: rawDelta },
    after: { suggestedLoadKg: suggested, deltaPct: applied },
    ...emptyAction(),
    loadDeltaPct: applied,
    suggestedLoadKg: suggested,
  };
}

export function evaluateSession(input: EvaluateInput): AdjustmentDraft[] {
  const increment = input.plateIncrementKg ?? PLATE_INCREMENT_KG;
  const events = [
    evaluateOvershoot(input, increment),
    evaluateUndershoot(input, increment),
    evaluateStop(input),
    evaluateAccessoryRange(input),
    evaluateThreeMrs(input),
    evaluateProgression(input, increment),
  ];
  return events.filter((event): event is AdjustmentDraft => event !== null);
}

/** 每個動作各自計算，3mrs 的結果不會改到其他主項。 */
export function evaluateDay(
  items: EvaluateInput[],
): Map<string, AdjustmentDraft[]> {
  const results = new Map<string, AdjustmentDraft[]>();
  for (const item of items) {
    results.set(item.prescription.id, evaluateSession(item));
  }
  return results;
}

export function recommendedNextSetLoad(
  input: EvaluateInput,
  events: AdjustmentDraft[],
  rejectedRuleIds: RuleId[] = [],
): number {
  const increment = input.plateIncrementKg ?? PLATE_INCREMENT_KG;
  const rejected = new Set(rejectedRuleIds);
  let load = input.prescription.plannedLoadKg;
  const hasWorkingSet = workingSets(input.sets).length > 0;

  const undershoot = events.find((event) => event.ruleId === "R-SD-UNDERSHOOT");
  if (
    undershoot?.suggestedLoadKg != null &&
    !rejected.has("R-SD-UNDERSHOOT") &&
    hasWorkingSet
  ) {
    load = undershoot.suggestedLoadKg;
  }

  const overshoot = events.find((event) => event.ruleId === "R-SD-OVERSHOOT");
  if (
    overshoot?.suggestedLoadKg != null &&
    !rejected.has("R-SD-OVERSHOOT") &&
    hasWorkingSet
  ) {
    load = overshoot.suggestedLoadKg;
  }

  return roundToPlateKg(
    Math.min(load, input.prescription.loadRangeMaxKg),
    increment,
  );
}
