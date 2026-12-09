import { addDays, weekStart } from "@/lib/dates";
import { recovery } from "@/lib/insights";
import { persistentPains } from "@/lib/pain";
import { buildCurveReport, CURVE_STATUS_LABEL, LIFT_LABEL, type CurveStatus } from "@/lib/progression-curve";
import { trainingLoad } from "@/lib/training-load";
import type { Database, Readiness } from "@/lib/types";

/**
 * 教練儀表板：把學員的狀態（本週 vs 上週）、RPE 目標 vs 實際、主項推進、需要注意的事整合成一份。
 * 只彙整與提出看法，不改任何資料；要不要調整由教練決定。
 */

export type MetricKey = "sleepHours" | "hrv" | "restingHr" | "steps" | "bodyweightKg" | "gripKg" | "soreness" | "stress" | "mood";
/** up：越高越好；down：越低越好；none：只呈現，不判斷好壞 */
export type Better = "up" | "down" | "none";

export const METRICS: { key: MetricKey; label: string; unit: string; better: Better; digits: number }[] = [
  { key: "sleepHours", label: "睡眠", unit: "小時", better: "up", digits: 1 },
  { key: "hrv", label: "HRV", unit: "ms", better: "up", digits: 0 },
  { key: "restingHr", label: "靜態心跳", unit: "bpm", better: "down", digits: 0 },
  { key: "soreness", label: "痠痛", unit: "/5", better: "down", digits: 1 },
  { key: "stress", label: "壓力", unit: "/5", better: "down", digits: 1 },
  { key: "mood", label: "心情", unit: "/5", better: "up", digits: 1 },
  { key: "gripKg", label: "握力", unit: "kg", better: "up", digits: 1 },
  { key: "bodyweightKg", label: "體重", unit: "kg", better: "none", digits: 1 },
  { key: "steps", label: "步數", unit: "步", better: "none", digits: 0 },
];

/** 本週 vs 上週差多少才算「有變化」（避免小數點雜訊被標成變好／變差） */
const MEANINGFUL: Record<MetricKey, number> = {
  sleepHours: 0.3, hrv: 3, restingHr: 2, soreness: 0.5, stress: 0.5, mood: 0.5, gripKg: 1, bodyweightKg: 0.5, steps: 1000,
};

export type Change = "better" | "worse" | "same" | "unknown";

export interface MetricCompare {
  key: MetricKey;
  label: string;
  unit: string;
  better: Better;
  thisWeek: number | null;
  lastWeek: number | null;
  delta: number | null;
  change: Change;
  /** 近 28 天每天的數值（沒填就是 null），畫小走勢圖用 */
  series: { date: string; value: number | null }[];
}

export interface RpeWeek {
  weekStart: string;
  /** 頂組：學員回報的 RPE 與課表目標 */
  rpe: number | null;
  target: number | null;
  /** 正式組平均（回報 − 目標） */
  gap: number | null;
  maxKg: number;
}

export interface LiftPanel {
  lift: string;
  label: string;
  status: CurveStatus;
  statusLabel: string;
  weeks: RpeWeek[];
  reasons: string[];
  suggestion: { loadKg: number; ratePct: number; reps: number; targetRpe: number | null; basis: string } | null;
}

export type AlertTone = "bad" | "warn" | "good";
export interface DashAlert { tone: AlertTone; title: string; detail: string }

export interface Dashboard {
  today: string;
  thisWeek: string;
  lastWeek: string;
  /** 本週已經過了幾天（含今天） */
  daysIntoWeek: number;
  metrics: MetricCompare[];
  lifts: LiftPanel[];
  load: { weeks: { week: string; load: number }[]; thisWeek: number; avg4: number | null; ratio: number | null };
  alerts: DashAlert[];
}

const round = (n: number, digits: number) => { const f = 10 ** digits; return Math.round(n * f) / f; };

function mean(rows: Readiness[], key: MetricKey, digits: number): number | null {
  const xs = rows.map((r) => r[key]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  return xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length, digits) : null;
}

export function compareMetric(rows: Readiness[], key: MetricKey, thisWeek: string, today: string): Omit<MetricCompare, "series" | "label" | "unit"> {
  const def = METRICS.find((m) => m.key === key)!;
  const lastStart = addDays(thisWeek, -7);
  // 本週只算到今天；上週算整週（週一到週日）
  const cur = mean(rows.filter((r) => r.date >= thisWeek && r.date <= today), key, def.digits);
  const prev = mean(rows.filter((r) => r.date >= lastStart && r.date < thisWeek), key, def.digits);
  const delta = cur != null && prev != null ? round(cur - prev, def.digits) : null;
  let change: Change = "unknown";
  if (delta != null) {
    if (Math.abs(delta) < MEANINGFUL[key] || def.better === "none") change = "same";
    else change = (delta > 0) === (def.better === "up") ? "better" : "worse";
  }
  return { key, better: def.better, thisWeek: cur, lastWeek: prev, delta, change };
}

export function buildDashboard(db: Database, studentId: string, today: string): Dashboard {
  const thisWeek = weekStart(today);
  const lastWeek = addDays(thisWeek, -7);
  const rows = db.readiness.filter((r) => r.studentId === studentId && r.date <= today && r.date >= addDays(today, -27));
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const dates = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));

  const metrics: MetricCompare[] = METRICS.map((m) => ({
    ...compareMetric(rows, m.key, thisWeek, today),
    label: m.label,
    unit: m.unit,
    series: dates.map((date) => {
      const v = byDate.get(date)?.[m.key];
      return { date, value: typeof v === "number" ? v : null };
    }),
  }));

  // 推進曲線：把「這週」當成被評估的那週（排下週用），所以本週的課也算進來
  const curve = buildCurveReport(db, studentId, addDays(thisWeek, 7));
  const lifts: LiftPanel[] = curve.lifts.map((l) => ({
    lift: l.lift,
    label: LIFT_LABEL[l.lift],
    status: l.status,
    statusLabel: CURVE_STATUS_LABEL[l.status],
    weeks: l.weeks.map((w) => ({ weekStart: w.weekStart, rpe: w.topRpe, target: w.topTargetRpe, gap: w.avgRpeGap, maxKg: w.maxKg })),
    reasons: l.reasons,
    suggestion: l.suggestion,
  }));

  const load = trainingLoad(db, studentId, today);

  // ---- 需要注意 ----
  const alerts: DashAlert[] = [];
  for (const p of persistentPains(db, studentId, today)) {
    alerts.push({ tone: p.lastLevel >= 3 ? "bad" : "warn", title: `${p.label}持續不適 ${p.days} 天`,
      detail: `最近 ${p.lastDate.slice(5)} 程度 ${p.lastLevel}/5${p.exercises.length ? `，近期做過：${p.exercises.slice(0, 3).join("、")}` : ""}` });
  }
  for (const r of recovery(rows, today).metrics) {
    if (r.flag === "watch") alerts.push({ tone: "warn", title: `${r.label}偏離基準`, detail: `${r.note}（近 7 天 ${r.avg7}${r.unit}，28 天 ${r.avg28}${r.unit}）` });
  }
  for (const l of lifts) {
    const w = l.weeks.find((x) => x.weekStart === thisWeek) ?? l.weeks.find((x) => x.weekStart === lastWeek);
    if (w?.gap != null && w.gap >= 1) alerts.push({ tone: "warn", title: `${l.label} RPE 比目標高 ${w.gap}`, detail: "學員覺得比課表設定的重：可能疲勞累積或重量偏重" });
    else if (w?.gap != null && w.gap <= -1) alerts.push({ tone: "good", title: `${l.label} RPE 比目標低 ${Math.abs(w.gap)}`, detail: "比預期輕鬆：下週可能還有加重空間" });
    if (l.status === "fatigue" || l.status === "stall") alerts.push({ tone: "warn", title: `${l.label}：${l.statusLabel}`, detail: l.reasons[0] ?? "" });
  }
  if (load.ratio != null && load.ratio >= 1.3) alerts.push({ tone: "warn", title: `訓練負荷是前 4 週的 ${load.ratio} 倍`, detail: "負荷上升得比較快，留意恢復" });
  const worse = metrics.filter((m) => m.change === "worse").map((m) => m.label);
  if (worse.length >= 3) alerts.push({ tone: "warn", title: `${worse.length} 項狀態比上週差`, detail: worse.join("、") });
  const order: Record<AlertTone, number> = { bad: 0, warn: 1, good: 2 };
  alerts.sort((a, b) => order[a.tone] - order[b.tone]);

  const daysIntoWeek = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${thisWeek}T00:00:00Z`)) / 86_400_000) + 1;
  return { today, thisWeek, lastWeek, daysIntoWeek, metrics, lifts, load, alerts };
}
