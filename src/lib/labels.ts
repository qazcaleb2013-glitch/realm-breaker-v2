import type { Phase, Scheme } from "@/lib/domain";
import type { RuleId, VolumeMode } from "@/lib/rules/engine";

export const MEDICAL_DISCLAIMER =
  "本系統是訓練管理工具，只依規則整理課表與紀錄，不提供醫療診斷或治療建議。疼痛、受傷或不適請另詢合格醫療專業人員。";

export const READINESS_NOTE =
  "晨間六項實測數值，僅紀錄供日後回顧，不限制當日重量或組數，也不是醫療診斷。";

export const READINESS_ELEMENTS = [
  { key: "hrvMs", label: "睡眠 HRV", unit: "ms", placeholder: "例如 62", step: "1" },
  { key: "restingHrBpm", label: "靜態心跳", unit: "bpm", placeholder: "例如 56", step: "1" },
  { key: "bodyweightKg", label: "體重", unit: "kg", placeholder: "例如 78.4", step: "0.1" },
  { key: "sleepHours", label: "睡眠時間", unit: "小時", placeholder: "例如 7.5", step: "0.25" },
  { key: "waistCm", label: "腰圍", unit: "cm", placeholder: "例如 82", step: "0.5" },
  { key: "gripKg", label: "握力", unit: "kg · 左右平均", placeholder: "例如 48", step: "0.5" },
] as const;

export const PHASE_LABEL: Record<Phase, string> = {
  gpp_bridge: "橋接週期（體能週期）",
  high_volume: "高容量耐受週期",
  strength_completion: "綜合力量補全週期",
  base_strength: "基礎力量穩態週期",
  peak: "Peak（波形疊量週期）",
};

export const RULE_LABEL: Record<RuleId, string> = {
  "R-SD-OVERSHOOT": "第一組超標 −3%",
  "R-SD-UNDERSHOOT": "第一組偏低 +3%",
  "R-SD-STOP": "提前達標停組",
  "R-ACC-RANGE": "容量課加組",
  "R-3MRS": "三組技術力竭",
  "R-B-HOLD": "規則 B・維持",
  "R-B-PLUS5": "規則 B・+5%",
  "R-B-PLUS2.5": "規則 B・+2.5%",
  "R-D2CAP": "D2 週進階上限",
};

export const STATUS_LABEL = {
  applied: "已套用",
  pending_review: "待教練覆核",
  rejected_by_student: "已拒絕並通知教練",
  coach_approved: "教練已核准",
  coach_overridden: "教練已覆寫",
} as const;

export function schemeLabel(scheme: Scheme, isMainLift: boolean): string {
  if (scheme === "3mrs") return "3MRS";
  return isMainLift ? "主項" : "輔助";
}

export function volumeModeLabel(mode: VolumeMode): string {
  return mode === "anchored" ? "強度／技術" : "容量課";
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatAvg(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

export function formatTaipeiDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayText = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
  const weekday = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "UTC",
    weekday: "short",
  }).format(date);
  return `${dayText} ${weekday}`;
}

export function formatTaipeiDateTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

export function todayInTaipei(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
