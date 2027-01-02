import { DEFAULT_LOAD_STEP } from "@/lib/load-step";
import { backoffKg, roundPlate } from "@/lib/progression";
import type { VolumeMode } from "@/lib/rules";
import type { Effort, PrescriptionScheme, SetLog } from "@/lib/types";

export interface StudentRxLike {
  isMain: boolean;
  sets: number;
  reps: number;
  effort?: Effort;
  targetRpe: number;
  targetRir?: number | null;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg?: number;
  volumeMode?: VolumeMode;
  maxExtraSets?: number;
  scheme?: PrescriptionScheme | string;
  topSetReps?: number | null;
  backoffPct?: number | null;
  backoffRpe?: number | null;
}

export interface PrescriptionLine {
  key: string;
  role: "topset" | "backoff" | "straight";
  tag: string | null;
  setsRepsText: string;
  effortText: string;
  loadText: string | null;
  extraText: string | null;
  text: string;
}

export interface BackoffWeightInfo {
  exactKg: number | null;
  minKg: number | null;
  maxKg: number | null;
  pct: number;
  step: number;
  basedOnActual: boolean;
  loadText: string;
}

export interface SetProgressInfo {
  done: number;
  planned: number;
  isTopSet: boolean;
  topDone: number;
  topPlanned: number;
  backoffDone: number;
  backoffPlanned: number;
  primaryLabel: string;
  breakdownLabel: string | null;
}

export interface CurrentSetInfo {
  setNo: number;
  phase: "topset" | "backoff" | "straight";
  roleLabel: string | null;
  /** 例如「第 1 組 · 頂組」或「第 2 組 · 回拉組 1/3」 */
  titleLabel: string;
  /** 例如「目標 5 下 @RPE 6.5」或「目標 10 下 · 保留 2 下（RIR 2）」 */
  targetSummary: string;
  /** 例如「第 1 組 · 頂組 · 目標 5 下 @RPE 6.5」 */
  headerLabel: string;
  targetReps: number;
  targetRpe: number;
  suggestedLoadKg: number | null;
  calculatedBackoffKg: number | null;
  topKgUsed: number | null;
  loadHint: string | null;
  /** 頂組或固定組數主項才套用重量區間判斷，回拉組不套用頂組區間 */
  isRangeApplicable: boolean;
}

/** 乾淨顯示公斤數：最多小數點後兩位，去掉多餘的 0。 */
export function formatKgValue(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** 學員端回拉與建議重量採用的槓片級距：優先用教練設定，未設時採用一般健身房標準 2.5 kg。 */
export function resolvePlateStep(coachStep?: number | null): number {
  if (typeof coachStep === "number" && Number.isFinite(coachStep) && coachStep > 0) {
    return coachStep;
  }
  return DEFAULT_LOAD_STEP;
}

/** 這個處方是否為「頂組＋回拉組」結構。 */
export function isTopSetRx(rx: Pick<StudentRxLike, "isMain" | "scheme" | "sets">): boolean {
  return rx.isMain && rx.scheme === "topset" && rx.sets >= 2;
}

/** 學員端白話強度標示。 */
export function formatStudentEffort(
  effort: Effort | undefined,
  targetRpe: number,
  targetRir: number | null | undefined,
  style: "full" | "compact" = "full",
): string {
  if (effort === "rir") {
    const r = targetRir ?? Math.max(0, 10 - targetRpe);
    return style === "compact" ? `RIR ${r}（保留 ${r} 下）` : `目標 RIR ${r}（保留 ${r} 下）`;
  }
  if (effort === "mrs") {
    return style === "compact" ? "做到技術力竭" : "做到技術力竭（動作變形即停）";
  }
  const rpeText = targetRpe === 0 ? "<4" : String(targetRpe);
  return style === "compact" ? `RPE ${rpeText}` : `目標 RPE ${rpeText}`;
}

function formatCurrentEffort(effort: Effort | undefined, targetRpe: number, targetRir: number | null | undefined): string {
  if (effort === "rir") {
    const r = targetRir ?? Math.max(0, 10 - targetRpe);
    return `RIR ${r}（保留 ${r} 下）`;
  }
  if (effort === "mrs") return "做到技術力竭";
  return targetRpe === 0 ? "@RPE <4" : `@RPE ${targetRpe}`;
}

function formatLoadRange(rx: Pick<StudentRxLike, "loadMinKg" | "loadMaxKg" | "plannedKg">): string | null {
  if (rx.loadMaxKg > rx.loadMinKg && rx.loadMinKg > 0) {
    return `${formatKgValue(rx.loadMinKg)} 至 ${formatKgValue(rx.loadMaxKg)} kg`;
  }
  if (rx.loadMaxKg > 0) {
    return `${formatKgValue(rx.loadMaxKg)} kg`;
  }
  if (rx.plannedKg && rx.plannedKg > 0) {
    return `${formatKgValue(rx.plannedKg)} kg`;
  }
  return null;
}

function formatSetCount(sets: number, volumeMode?: VolumeMode, maxExtraSets?: number): string {
  if (volumeMode === "unlimited") return `至少 ${sets} 組`;
  if (volumeMode === "capacity" && maxExtraSets && maxExtraSets > 0) {
    return `${sets} 至 ${sets + maxExtraSets} 組`;
  }
  return `${sets} 組`;
}

/**
 * 計算回拉組重量與白話顯示：
 * - 已記錄頂組時：依實際頂組重量 × 百分比，四捨五入到槓片級距。
 * - 尚未記錄頂組時：依頂組重量區間（或單一計畫重量）× 百分比，各自四捨五入到槓片級距。
 */
export function computeBackoffWeight(
  rx: Pick<StudentRxLike, "loadMinKg" | "loadMaxKg" | "plannedKg" | "backoffPct">,
  topKgLogged?: number | null,
  coachStep?: number | null,
): BackoffWeightInfo {
  const pct = rx.backoffPct ?? 85;
  const step = resolvePlateStep(coachStep);

  if (typeof topKgLogged === "number" && Number.isFinite(topKgLogged) && topKgLogged > 0) {
    const exactKg = backoffKg(topKgLogged, pct, step);
    return {
      exactKg,
      minKg: exactKg,
      maxKg: exactKg,
      pct,
      step,
      basedOnActual: true,
      loadText: `約 ${formatKgValue(exactKg)} kg（頂組的 ${pct}%）`,
    };
  }

  if (rx.loadMaxKg > rx.loadMinKg && rx.loadMinKg > 0) {
    const minKg = backoffKg(rx.loadMinKg, pct, step);
    const maxKg = backoffKg(rx.loadMaxKg, pct, step);
    const loadText =
      minKg === maxKg
        ? `約 ${formatKgValue(minKg)} kg（頂組的 ${pct}%）`
        : `約 ${formatKgValue(minKg)} 至 ${formatKgValue(maxKg)} kg（頂組的 ${pct}%）`;
    return {
      exactKg: minKg === maxKg ? minKg : null,
      minKg,
      maxKg,
      pct,
      step,
      basedOnActual: false,
      loadText,
    };
  }

  const singleBase = rx.loadMaxKg > 0 ? rx.loadMaxKg : rx.plannedKg && rx.plannedKg > 0 ? rx.plannedKg : 0;
  if (singleBase > 0) {
    const exactKg = backoffKg(singleBase, pct, step);
    return {
      exactKg,
      minKg: exactKg,
      maxKg: exactKg,
      pct,
      step,
      basedOnActual: false,
      loadText: `約 ${formatKgValue(exactKg)} kg（頂組的 ${pct}%）`,
    };
  }

  return {
    exactKg: null,
    minKg: null,
    maxKg: null,
    pct,
    step,
    basedOnActual: false,
    loadText: `頂組的 ${pct}%`,
  };
}

/**
 * 學員端處方多列格式化：
 * - 頂組＋回拉組分成兩列，清楚區分「頂組」與「回拉組」，並明確標示頂組重量區間與回拉組換算重量；
 * - 固定組數（含容量加組、無限加組、RPE、RIR、技術力竭）回傳單列白話處方。
 */
export function formatStudentPrescriptionLines(
  rx: StudentRxLike,
  opts?: { topKgLogged?: number | null; coachStep?: number | null },
): PrescriptionLine[] {
  const effort = rx.effort ?? "rpe";

  if (isTopSetRx(rx)) {
    const topReps = rx.topSetReps ?? rx.reps;
    const backoffSets = Math.max(1, rx.sets - 1);
    const topEffort = formatStudentEffort(effort, rx.targetRpe, rx.targetRir, "compact");
    const backoffEffort = formatStudentEffort(effort, rx.backoffRpe ?? rx.targetRpe, rx.targetRir, "compact");
    const topLoad = formatLoadRange(rx);
    const backoff = computeBackoffWeight(rx, opts?.topKgLogged, opts?.coachStep);
    const backoffSetCount = formatSetCount(backoffSets, rx.volumeMode, rx.maxExtraSets);
    const backoffExtra = rx.volumeMode === "unlimited" ? "可依體感加組" : null;

    const topSetsReps = `1 組 × ${topReps} 下`;
    const backoffSetsReps = `${backoffSetCount} × ${rx.reps} 下`;

    return [
      {
        key: "topset",
        role: "topset",
        tag: "頂組",
        setsRepsText: topSetsReps,
        effortText: topEffort,
        loadText: topLoad,
        extraText: null,
        text: [`頂組 ${topSetsReps}`, topEffort, topLoad].filter(Boolean).join(" · "),
      },
      {
        key: "backoff",
        role: "backoff",
        tag: "回拉組",
        setsRepsText: backoffSetsReps,
        effortText: backoffEffort,
        loadText: backoff.loadText,
        extraText: backoffExtra,
        text: [`回拉組 ${backoffSetsReps}`, backoffEffort, backoff.loadText, backoffExtra].filter(Boolean).join(" · "),
      },
    ];
  }

  const setsRepsText = `${formatSetCount(rx.sets, rx.volumeMode, rx.maxExtraSets)} × ${rx.reps} 下`;
  const effortText = formatStudentEffort(effort, rx.targetRpe, rx.targetRir, "full");
  const loadText = formatLoadRange(rx);
  const extraText = rx.volumeMode === "unlimited" ? "可依體感加組" : null;

  return [
    {
      key: "straight",
      role: "straight",
      tag: null,
      setsRepsText,
      effortText,
      loadText,
      extraText,
      text: [setsRepsText, effortText, loadText, extraText].filter(Boolean).join(" · "),
    },
  ];
}

/** 精簡單行摘要（供已完成動作收合列使用）。 */
export function formatStudentPrescriptionCompact(rx: StudentRxLike): string {
  if (isTopSetRx(rx)) {
    const topReps = rx.topSetReps ?? rx.reps;
    const backoffSets = Math.max(1, rx.sets - 1);
    return `頂組 1 組 × ${topReps} 下 · 回拉 ${backoffSets} 組 × ${rx.reps} 下`;
  }
  return `${formatSetCount(rx.sets, rx.volumeMode, rx.maxExtraSets)} × ${rx.reps} 下`;
}

/** 計算組數進度與頂組／回拉組細分。 */
export function describeSetProgress(rx: StudentRxLike, doneCount: number): SetProgressInfo {
  const done = Math.max(0, doneCount);
  const planned = rx.sets;
  const unlimited = rx.volumeMode === "unlimited";
  const capacityMax = rx.volumeMode === "capacity" && rx.maxExtraSets && rx.maxExtraSets > 0 ? planned + rx.maxExtraSets : null;

  const primaryLabel = unlimited
    ? `已做 ${done} 組（至少 ${planned}）`
    : capacityMax
      ? `${done} / ${planned} 至 ${capacityMax} 組`
      : `${done} / ${planned} 組`;

  if (isTopSetRx(rx)) {
    const topDone = Math.min(done, 1);
    const backoffPlanned = Math.max(1, planned - 1);
    const backoffDone = Math.max(0, done - 1);
    const breakdownLabel = unlimited
      ? `頂組 ${topDone}/1 · 回拉 ${backoffDone}/${backoffPlanned}+`
      : `頂組 ${topDone}/1 · 回拉 ${backoffDone}/${backoffPlanned}`;
    return {
      done,
      planned,
      isTopSet: true,
      topDone,
      topPlanned: 1,
      backoffDone,
      backoffPlanned,
      primaryLabel,
      breakdownLabel,
    };
  }

  return {
    done,
    planned,
    isTopSet: false,
    topDone: 0,
    topPlanned: 0,
    backoffDone: 0,
    backoffPlanned: 0,
    primaryLabel,
    breakdownLabel: null,
  };
}

/** 已記錄正式組的左側標籤（workingIndex 從 1 開始）。 */
export function workingSetBadge(rx: Pick<StudentRxLike, "isMain" | "scheme" | "sets">, workingIndex: number): string {
  if (isTopSetRx(rx)) {
    return workingIndex === 1 ? "頂組" : `回拉 ${workingIndex - 1}`;
  }
  return String(workingIndex).padStart(2, "0");
}

/**
 * 決定目前這一組的角色標示、目標次數、目標 RPE 與合理建議重量：
 * - 頂組尚未記錄：標示「第 1 組 · 頂組 · 目標 X 下 @RPE Y」，重量採本週頂組計畫重量（四捨五入至槓片級距），不誤拿上週回拉組重量。
 * - 進入回拉組：標示「第 2 組 · 回拉組 1/3 · 目標 X 下 @RPE Y」，次數切回拉次數、RPE 切回拉目標 RPE、重量依實際頂組計算並取槓片級距。
 */
export function describeCurrentSet(
  rx: StudentRxLike,
  workingSets: Pick<SetLog, "loadKg" | "reps" | "rpe">[],
  opts?: { coachStep?: number | null; pendingWorkingCount?: number },
): CurrentSetInfo {
  const effort = rx.effort ?? "rpe";
  const step = resolvePlateStep(opts?.coachStep);
  const doneCount = workingSets.length;
  const effectiveDone = doneCount + (opts?.pendingWorkingCount ?? 0);
  const setNo = effectiveDone + 1;

  if (isTopSetRx(rx)) {
    const backoffPlanned = Math.max(1, rx.sets - 1);
    const pct = rx.backoffPct ?? 85;
    const isTopNext = effectiveDone === 0;

    if (isTopNext) {
      const targetReps = rx.topSetReps ?? rx.reps;
      const targetRpe = rx.targetRpe;
      const eff = formatCurrentEffort(effort, targetRpe, rx.targetRir);
      const roleLabel = "頂組";
      const titleLabel = `第 ${setNo} 組 · ${roleLabel}`;
      const targetSummary = effort === "rpe" ? `目標 ${targetReps} 下 ${eff}` : `目標 ${targetReps} 下 · ${eff}`;
      const hasRange = rx.loadMaxKg > rx.loadMinKg && rx.loadMinKg > 0;
      const plannedBase =
        rx.plannedKg && rx.plannedKg > 0
          ? rx.plannedKg
          : hasRange
            ? (rx.loadMinKg + rx.loadMaxKg) / 2
            : rx.loadMaxKg > 0
              ? rx.loadMaxKg
              : 0;
      const suggestedLoadKg = plannedBase > 0 ? roundPlate(plannedBase, step) : null;
      const loadRange = formatLoadRange(rx);
      const loadHint = loadRange ? (hasRange ? `頂組區間 ${loadRange}` : `頂組目標 ${loadRange}`) : null;

      return {
        setNo,
        phase: "topset",
        roleLabel,
        titleLabel,
        targetSummary,
        headerLabel: `${titleLabel} · ${targetSummary}`,
        targetReps,
        targetRpe,
        suggestedLoadKg,
        calculatedBackoffKg: null,
        topKgUsed: null,
        loadHint,
        isRangeApplicable: hasRange,
      };
    }

    const backoffNo = effectiveDone;
    const isExtra = backoffNo > backoffPlanned;
    const roleLabel = isExtra
      ? rx.volumeMode === "unlimited"
        ? `回拉組 ${backoffNo}`
        : "加練回拉組"
      : `回拉組 ${backoffNo}/${backoffPlanned}`;
    const targetReps = rx.reps;
    const targetRpe = rx.backoffRpe ?? rx.targetRpe;
    const eff = formatCurrentEffort(effort, targetRpe, rx.targetRir);
    const titleLabel = `第 ${setNo} 組 · ${roleLabel}`;
    const targetSummary = effort === "rpe" ? `目標 ${targetReps} 下 ${eff}` : `目標 ${targetReps} 下 · ${eff}`;

    const topKgUsed = workingSets[0]?.loadKg && workingSets[0].loadKg > 0 ? workingSets[0].loadKg : null;
    const backoffInfo = computeBackoffWeight(rx, topKgUsed, opts?.coachStep);
    const calculatedBackoffKg =
      backoffInfo.exactKg ??
      (rx.plannedKg && rx.plannedKg > 0 ? backoffKg(rx.plannedKg, pct, step) : backoffInfo.minKg);
    const prevBackoff = doneCount >= 2 ? workingSets[doneCount - 1] : null;
    const suggestedLoadKg = prevBackoff && prevBackoff.loadKg > 0 ? prevBackoff.loadKg : calculatedBackoffKg;
    const loadHint =
      topKgUsed && calculatedBackoffKg
        ? `依頂組 ${formatKgValue(topKgUsed)} kg 的 ${pct}% · 約 ${formatKgValue(calculatedBackoffKg)} kg`
        : backoffInfo.loadText;

    return {
      setNo,
      phase: "backoff",
      roleLabel,
      titleLabel,
      targetSummary,
      headerLabel: `${titleLabel} · ${targetSummary}`,
      targetReps,
      targetRpe,
      suggestedLoadKg,
      calculatedBackoffKg,
      topKgUsed,
      loadHint,
      isRangeApplicable: false,
    };
  }

  const isExtra = setNo > rx.sets;
  const roleLabel = isExtra ? (rx.volumeMode === "unlimited" ? "加組" : "加練組") : null;
  const targetReps = rx.reps;
  const targetRpe = rx.targetRpe;
  const eff = formatCurrentEffort(effort, targetRpe, rx.targetRir);
  const titleLabel = roleLabel ? `第 ${setNo} 組 · ${roleLabel}` : `第 ${setNo} 組`;
  const targetSummary = effort === "rpe" ? `目標 ${targetReps} 下 ${eff}` : `目標 ${targetReps} 下 · ${eff}`;
  const hasRange = rx.isMain && rx.loadMaxKg > rx.loadMinKg && rx.loadMinKg > 0;
  const loadRange = formatLoadRange(rx);
  const loadHint = hasRange && loadRange ? `建議區間 ${loadRange}` : null;

  return {
    setNo,
    phase: "straight",
    roleLabel,
    titleLabel,
    targetSummary,
    headerLabel: `${titleLabel} · ${targetSummary}`,
    targetReps,
    targetRpe,
    suggestedLoadKg: rx.plannedKg && rx.plannedKg > 0 ? roundPlate(rx.plannedKg, step) : null,
    calculatedBackoffKg: null,
    topKgUsed: null,
    loadHint,
    isRangeApplicable: hasRange,
  };
}
