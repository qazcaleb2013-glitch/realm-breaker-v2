/**
 * 推進曲線：用學生「實際選的重量」看每週強度，判斷是否在這位學員自己的推進曲線上，
 * 再配合推進之後的反應（RPE、完成組數、恢復數據、學生回饋），給下週的推進建議。
 *
 * 不用剩餘次數換算 e1RM（教練的 RPE 量表在 8 以下不是用剩餘次數定義的）。
 * 只比較同一個動作的實際重量；次數變了會註明，不硬換算。
 *
 * 只產生看法與建議，**不會寫入課表**；教練決定。純函式，不碰儲存。
 */
import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { Database, MainLift } from "@/lib/domain";
import { liftFamilyOf } from "@/lib/progress/analytics";

export const CURVE_SETTINGS = {
  /** 往回看幾週 */
  weeks: 6,
  /** 估個人推進速率最少要幾週有紀錄 */
  minTrendWeeks: 3,
  /** 沒有足夠資料時的預設每週推進（%），與規則引擎 +2.5% 一致 */
  defaultRatePct: 2.5,
  /** 建議的每週推進上限（%） */
  maxRatePct: 5,
  /** 頂組 RPE 高於目標幾格算超出 */
  overRpe: 1,
  /** 頂組 RPE 低於目標幾格算還有空間 */
  underRpe: 1,
  /** 重量變化在這個 % 以內視為持平 */
  flatPct: 0.5,
  /** 完成組數低於這個比例視為沒做完 */
  minCompletion: 0.8,
  /** 恢復數據：和前 3 週平均比 */
  recovery: { hrvDropPct: 7, rhrRiseBpm: 3, sleepDropH: 0.75 },
} as const;

export const CURVE_LIFTS: MainLift[] = ["squat", "bench", "deadlift"];
export const CURVE_LIFT_LABEL: Record<MainLift, string> = { squat: "深蹲", bench: "臥推", deadlift: "硬舉" };

export interface CurveWeek {
  weekStart: string;
  /** 最大強度：最重的正式組 */
  maxKg: number;
  topReps: number;
  topRpe: number | null;
  topTargetRpe: number | null;
  /** 平均強度：正式組平均重量 */
  avgKg: number;
  workingSets: number;
  prescribedSets: number;
  /** 正式組平均（RPE − 目標），沒有資料就 null */
  avgRpeGap: number | null;
}

export type CurveStatus = "on_track" | "room" | "over" | "fatigue" | "stall" | "no_data";

export const CURVE_STATUS_LABEL: Record<CurveStatus, string> = {
  on_track: "在推進曲線上",
  room: "還有空間",
  over: "超出目標",
  fatigue: "疲勞訊號",
  stall: "停滯",
  no_data: "上週沒有紀錄",
};

export interface CurveResponse {
  /** 給教練看的一句話 */
  text: string;
  tone: "good" | "warn" | "info";
}

export interface LiftCurve {
  lift: MainLift;
  /** 這一項追蹤的動作（近幾週正式組最多的那個名稱） */
  exercise: string;
  weeks: CurveWeek[];
  /** 個人推進速率：最大強度的週趨勢（%／週） */
  trend: { ratePct: number; noisePct: number; weeks: number } | null;
  status: CurveStatus;
  /** 判斷依據 */
  reasons: string[];
  /** 推進之後的反應 */
  responses: CurveResponse[];
  /** 下週建議：頂組重量（同次數、同目標 RPE）與推進 %；停在原地時 ratePct = 0 */
  suggestion: { loadKg: number; ratePct: number; reps: number; targetRpe: number | null; basis: string } | null;
}

export interface CurveReport {
  /** 被評估的那一週（要排的那週的前一週）的週一 */
  weekStart: string;
  /** 恢復數據（全身指標，不分項目） */
  recovery: CurveResponse[];
  lifts: LiftCurve[];
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const toPlate = (value: number) => Math.round(value / 1.25) * 1.25;
const pct = (to: number, from: number) => round1(((to - from) / from) * 100);

interface FlatSet {
  week: string;
  exercise: string;
  prescriptionId: string;
  loadKg: number;
  reps: number;
  rpe: number;
  targetRpe: number;
}

/** 最小平方法：ln(重量) 對週序 → 每週 %，以及殘差的標準差（%）。 */
export function trendOf(points: { x: number; kg: number }[]): { ratePct: number; noisePct: number } | null {
  if (points.length < 2) return null;
  const ys = points.map((point) => Math.log(point.kg));
  const n = points.length;
  const mx = points.reduce((sum, point) => sum + point.x, 0) / n;
  const my = ys.reduce((sum, y) => sum + y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  points.forEach((point, index) => {
    sxx += (point.x - mx) ** 2;
    sxy += (point.x - mx) * (ys[index] - my);
  });
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const residuals = points.map((point, index) => ys[index] - (my + slope * (point.x - mx)));
  const noise = Math.sqrt(residuals.reduce((sum, r) => sum + r * r, 0) / Math.max(1, n - 2));
  return { ratePct: round1((Math.exp(slope) - 1) * 100), noisePct: round1(noise * 100) };
}

function mean(values: number[]): number | null {
  const list = values.filter((value) => value > 0);
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
}

/** 這一週與前 3 週比較的恢復數據（只看有填的欄位；0 視為沒填）。 */
function recoveryResponses(db: Database, studentId: string, weekStart: string): CurveResponse[] {
  const entries = db.readiness.filter((item) => item.studentId === studentId);
  const thisWeek = entries.filter((item) => item.date >= weekStart && item.date <= addDays(weekStart, 6));
  const before = entries.filter((item) => item.date >= addDays(weekStart, -21) && item.date < weekStart);
  const out: CurveResponse[] = [];
  const { hrvDropPct, rhrRiseBpm, sleepDropH } = CURVE_SETTINGS.recovery;
  const hrvNow = mean(thisWeek.map((item) => item.hrvMs));
  const hrvBase = mean(before.map((item) => item.hrvMs));
  if (hrvNow != null && hrvBase != null) {
    const change = pct(hrvNow, hrvBase);
    if (change <= -hrvDropPct) out.push({ tone: "warn", text: `HRV 比前 3 週平均低 ${Math.abs(change)}%` });
    else out.push({ tone: "good", text: `HRV 正常（${change > 0 ? "+" : ""}${change}%）` });
  }
  const rhrNow = mean(thisWeek.map((item) => item.restingHrBpm));
  const rhrBase = mean(before.map((item) => item.restingHrBpm));
  if (rhrNow != null && rhrBase != null && rhrNow - rhrBase >= rhrRiseBpm) {
    out.push({ tone: "warn", text: `靜態心跳比前 3 週平均高 ${round1(rhrNow - rhrBase)} bpm` });
  }
  const sleepNow = mean(thisWeek.map((item) => item.sleepHours));
  const sleepBase = mean(before.map((item) => item.sleepHours));
  if (sleepNow != null && sleepBase != null && sleepBase - sleepNow >= sleepDropH) {
    out.push({ tone: "warn", text: `睡眠比前 3 週平均少 ${round1(sleepBase - sleepNow)} 小時` });
  }
  return out;
}

/** 這一週學生拒絕的調整、留下的備註。 */
function feedbackResponses(db: Database, studentId: string, weekStart: string, prescriptionIds: Set<string>): CurveResponse[] {
  const out: CurveResponse[] = [];
  const rejected = db.decisions.filter(
    (item) => item.studentId === studentId && item.status === "rejected_by_student" && prescriptionIds.has(item.prescriptionId),
  ).length;
  if (rejected) out.push({ tone: "warn", text: `學生拒絕了 ${rejected} 次調整建議` });
  const dayIds = new Set(db.prescriptions.filter((item) => prescriptionIds.has(item.id)).map((item) => item.dayId));
  // 只看有練這一項的那幾天的備註。
  const notes = db.days
    .filter((day) => dayIds.has(day.id) && day.studentNote?.trim())
    .map((day) => `${day.date.slice(5).replace("-", "/")}：${day.studentNote!.trim().slice(0, 40)}`);
  for (const note of notes.slice(0, 2)) out.push({ tone: "info", text: `學生備註 ${note}` });
  return out;
}

/**
 * 排 planWeekStart 那一週的課時，評估前一週（以及往前幾週的曲線）。
 */
export function buildCurveReport(db: Database, studentId: string, planWeekStart: string): CurveReport {
  const lastWeek = addDays(isoWeekStart(planWeekStart), -7);
  const firstWeek = addDays(lastWeek, -7 * (CURVE_SETTINGS.weeks - 1));
  const days = new Map(
    db.days.filter((day) => day.studentId === studentId && day.date >= firstWeek && day.date <= addDays(lastWeek, 6)).map((day) => [day.id, day]),
  );
  const prescriptions = db.prescriptions.filter((item) => item.studentId === studentId && days.has(item.dayId));
  const rxById = new Map(prescriptions.map((item) => [item.id, item]));

  const sets: FlatSet[] = [];
  for (const set of db.setLogs) {
    if (set.studentId !== studentId || !set.isWorkingSet || !(set.loadKg > 0) || !(set.reps >= 1)) continue;
    const rx = rxById.get(set.prescriptionId);
    if (!rx) continue;
    sets.push({
      week: isoWeekStart(days.get(rx.dayId)!.date),
      exercise: rx.exercise.trim(),
      prescriptionId: rx.id,
      loadKg: set.loadKg,
      reps: set.reps,
      rpe: set.rpe,
      targetRpe: rx.targetRpe,
    });
  }

  const recovery = recoveryResponses(db, studentId, lastWeek);
  const recoveryWarnings = recovery.filter((item) => item.tone === "warn").length;

  const lifts = CURVE_LIFTS.map((lift): LiftCurve | null => {
    const mine = sets.filter((set) => liftFamilyOf(set.exercise) === lift);
    if (!mine.length) return null;
    // 追蹤正式組最多的那個動作名稱，避免變化式混在一起。
    const counts = new Map<string, number>();
    for (const set of mine) counts.set(set.exercise, (counts.get(set.exercise) ?? 0) + 1);
    const exercise = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const tracked = mine.filter((set) => set.exercise === exercise);

    const weeks: CurveWeek[] = [];
    for (let i = 0; i < CURVE_SETTINGS.weeks; i += 1) {
      const week = addDays(firstWeek, 7 * i);
      const list = tracked.filter((set) => set.week === week);
      if (!list.length) continue;
      const top = list.reduce((best, set) => (set.loadKg > best.loadKg || (set.loadKg === best.loadKg && set.rpe > best.rpe) ? set : best), list[0]);
      const gaps = list.filter((set) => set.rpe > 0 && set.targetRpe > 0).map((set) => set.rpe - set.targetRpe);
      const rxIds = new Set(list.map((set) => set.prescriptionId));
      const prescribedSets = [...rxIds].reduce((sum, id) => sum + (rxById.get(id)?.defaultSets ?? 0), 0);
      weeks.push({
        weekStart: week,
        maxKg: top.loadKg,
        topReps: top.reps,
        topRpe: top.rpe > 0 ? top.rpe : null,
        topTargetRpe: top.targetRpe > 0 ? top.targetRpe : null,
        avgKg: round1(list.reduce((sum, set) => sum + set.loadKg, 0) / list.length),
        workingSets: list.length,
        prescribedSets,
        avgRpeGap: gaps.length ? round1(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) : null,
      });
    }

    const trendPoints = weeks.map((week) => ({ x: Math.round((Date.parse(week.weekStart) - Date.parse(firstWeek)) / (7 * 86_400_000)), kg: week.maxKg }));
    const fit = weeks.length >= CURVE_SETTINGS.minTrendWeeks ? trendOf(trendPoints) : null;
    const trend = fit ? { ...fit, weeks: weeks.length } : null;

    const latest = weeks.find((week) => week.weekStart === lastWeek) ?? null;
    const previous = latest ? [...weeks].reverse().find((week) => week.weekStart < lastWeek) ?? null : null;
    const reasons: string[] = [];
    const responses: CurveResponse[] = [];
    let status: CurveStatus = "no_data";

    if (latest) {
      const gap = latest.topRpe != null && latest.topTargetRpe != null ? round1(latest.topRpe - latest.topTargetRpe) : null;
      const dMax = previous ? pct(latest.maxKg, previous.maxKg) : null;
      const dAvg = previous ? pct(latest.avgKg, previous.avgKg) : null;
      if (previous) {
        reasons.push(
          `最大強度 ${previous.maxKg} → ${latest.maxKg} kg（${dMax! > 0 ? "+" : ""}${dMax}%），平均強度 ${previous.avgKg} → ${latest.avgKg} kg（${dAvg! > 0 ? "+" : ""}${dAvg}%）`,
        );
        if (previous.topReps !== latest.topReps) reasons.push(`頂組次數不同（${previous.topReps} → ${latest.topReps} 下），強度變化包含次數因素`);
      } else {
        reasons.push(`最大強度 ${latest.maxKg} kg，平均強度 ${latest.avgKg} kg（之前幾週沒有同動作紀錄）`);
      }
      if (gap != null) reasons.push(`頂組 ${latest.maxKg}×${latest.topReps} @${latest.topRpe}，目標 @${latest.topTargetRpe}（${gap > 0 ? "+" : ""}${gap}）`);
      if (trend) {
        const expected = previous ? round1(trend.ratePct * Math.max(1, Math.round((Date.parse(latest.weekStart) - Date.parse(previous.weekStart)) / (7 * 86_400_000)))) : null;
        reasons.push(`個人推進速率 ${trend.ratePct > 0 ? "+" : ""}${trend.ratePct}%／週（${trend.weeks} 週，波動 ±${trend.noisePct}%）${expected != null ? `，預期這週 ${expected > 0 ? "+" : ""}${expected}%` : ""}`);
      }

      const rpeRise = previous && latest.topRpe != null && previous.topRpe != null ? latest.topRpe - previous.topRpe : null;
      const recent = weeks.slice(-3);
      const flatRun =
        recent.length === 3 && recent.every((week, index) => index === 0 || pct(week.maxKg, recent[index - 1].maxKg) <= CURVE_SETTINGS.flatPct);
      if (dMax != null && dMax <= CURVE_SETTINGS.flatPct && rpeRise != null && rpeRise >= 1) {
        status = "fatigue";
        reasons.push(`重量沒有增加，頂組 RPE 卻比前一週高 ${rpeRise}`);
      } else if (gap != null && gap >= CURVE_SETTINGS.overRpe) {
        status = "over";
      } else if (flatRun && (gap == null || gap >= 0)) {
        status = "stall";
        reasons.push("最大強度連續 3 週沒有上升");
      } else if (gap != null && gap <= -CURVE_SETTINGS.underRpe) {
        status = "room";
      } else {
        status = "on_track";
      }

      if (latest.prescribedSets > 0) {
        const ratio = latest.workingSets / latest.prescribedSets;
        if (ratio < CURVE_SETTINGS.minCompletion) responses.push({ tone: "warn", text: `正式組只完成 ${latest.workingSets}／${latest.prescribedSets} 組` });
        else responses.push({ tone: "good", text: `正式組完成 ${latest.workingSets}／${latest.prescribedSets} 組` });
      }
      if (latest.avgRpeGap != null && Math.abs(latest.avgRpeGap) >= 0.5) {
        responses.push({ tone: latest.avgRpeGap > 0 ? "warn" : "info", text: `正式組平均比目標 RPE ${latest.avgRpeGap > 0 ? "高" : "低"} ${Math.abs(latest.avgRpeGap)}` });
      }
      if (previous && dMax != null && dMax > CURVE_SETTINGS.flatPct && gap != null) {
        responses.push(
          gap <= 0.5
            ? { tone: "good", text: `加重 ${dMax}% 後頂組仍在目標 RPE，吸收良好` }
            : { tone: "warn", text: `加重 ${dMax}% 後頂組超出目標 ${gap}` },
        );
      }
      const rxIds = new Set(tracked.filter((set) => set.week === lastWeek).map((set) => set.prescriptionId));
      responses.push(...feedbackResponses(db, studentId, lastWeek, rxIds));
    }

    let suggestion: LiftCurve["suggestion"] = null;
    if (latest) {
      const base = trend && trend.ratePct > 0 ? Math.min(CURVE_SETTINGS.maxRatePct, trend.ratePct) : CURVE_SETTINGS.defaultRatePct;
      const baseText = trend && trend.ratePct > 0 ? "個人推進速率" : "預設 +2.5%（資料不足以估個人速率）";
      const warnings = responses.filter((item) => item.tone === "warn").length + recoveryWarnings;
      let ratePct: number;
      let basis: string;
      switch (status) {
        case "room":
          ratePct = Math.min(CURVE_SETTINGS.maxRatePct, round1(base * 1.5));
          basis = `頂組低於目標，用${baseText}的 1.5 倍`;
          break;
        case "on_track":
          ratePct = round1(base);
          basis = `照${baseText}`;
          break;
        case "over":
          ratePct = 0;
          basis = "頂組超出目標，先維持重量";
          break;
        case "fatigue":
          ratePct = 0;
          basis = "疲勞訊號，維持重量；若下週仍上升，考慮減量";
          break;
        case "stall":
          ratePct = 0;
          basis = "停滯，維持重量；考慮換刺激（次數、組數或變化式）";
          break;
        default:
          ratePct = 0;
          basis = "";
      }
      if (ratePct > 0 && warnings >= 2) {
        ratePct = round1(ratePct / 2);
        basis += `；推進後的反應與恢復有 ${warnings} 項警示，減半`;
      }
      suggestion = {
        loadKg: toPlate(latest.maxKg * (1 + ratePct / 100)),
        ratePct,
        reps: latest.topReps,
        targetRpe: latest.topTargetRpe,
        basis,
      };
    }

    return { lift, exercise, weeks, trend, status, reasons, responses, suggestion };
  });

  return { weekStart: lastWeek, recovery, lifts: lifts.filter((item): item is LiftCurve => item !== null) };
}
