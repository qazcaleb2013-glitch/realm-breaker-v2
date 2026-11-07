import { STATUS_THRESHOLDS as T } from "@/lib/coach/status-thresholds";

/** skip＝資料不夠，不參與合併。 */
export type Signal = "red" | "yellow" | "green" | "skip";

/** 燈號。unknown＝沒有任何一項夠格判斷。 */
export type Lamp = "red" | "yellow" | "green" | "unknown";

export function judgeHrv(today: number | null, prior: number[]): Signal {
  const samples = prior.filter((value) => value > 0);
  if (today == null || !(today > 0) || samples.length < T.minBaselineDays) return "skip";
  const baseline = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  if (!(baseline > 0)) return "skip";
  const drop = (baseline - today) / baseline;
  if (drop >= T.hrvRedDrop) return "red";
  if (drop >= T.hrvYellowDrop) return "yellow";
  return "green";
}

/** 今天 <5.5 紅；<6.5 黃。連續兩天落到黃（含更差）就升紅。 */
export function judgeSleep(todayHours: number | null, yesterdayHours: number | null): Signal {
  if (todayHours == null || !(todayHours > 0)) return "skip";
  if (todayHours < T.sleepRedHours) return "red";
  if (todayHours < T.sleepYellowHours) {
    if (yesterdayHours != null && yesterdayHours > 0 && yesterdayHours < T.sleepYellowHours) return "red";
    return "yellow";
  }
  return "green";
}

/** 本週平均實際 RPE 減目標。正值代表比處方更辛苦。 */
export function judgeRpeBias(bias: number | null): Signal {
  if (bias == null || !Number.isFinite(bias)) return "skip";
  if (bias >= T.rpeBiasRed) return "red";
  if (bias >= T.rpeBiasYellow) return "yellow";
  return "green";
}

/** 體重相對 7 天前的變化百分比，上升或下降都算。 */
export function judgeWeightChange(changePct: number | null): Signal {
  if (changePct == null || !Number.isFinite(changePct)) return "skip";
  const abs = Math.abs(changePct);
  if (abs >= T.weightRedPct) return "red";
  if (abs >= T.weightYellowPct) return "yellow";
  return "green";
}

/** 任一紅→紅；兩項以上黃→紅；一項黃→黃。都沒判斷則 unknown。 */
export function combineSignals(signals: Signal[]): Lamp {
  const judged = signals.filter((signal) => signal !== "skip");
  if (judged.length === 0) return "unknown";
  if (judged.some((signal) => signal === "red")) return "red";
  const yellows = judged.filter((signal) => signal === "yellow").length;
  if (yellows >= 2) return "red";
  if (yellows === 1) return "yellow";
  return "green";
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
