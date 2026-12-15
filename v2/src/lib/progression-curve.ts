import { LIFT_LABEL, liftOf, type Lift } from "@/lib/analytics";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { normalizeProgression, roundPlate } from "@/lib/progression";
import { rpeIsPicked, targetRpeResolver } from "@/lib/rpe-target";
import { currentRun, decideConcentrate, decideMode, personalProfile, type Concentrate, type PersonalProfile, type ProgressionMode } from "@/lib/progression-mode";
import { loadByTable, studentE1rm, tableFor } from "@/lib/rpe-table";
import { loadStepFor } from "@/lib/load-step";
import type { Database } from "@/lib/types";

/**
 * 推進曲線：用學員「實際選的重量」看每週強度（最大強度＝最重的正式組，平均強度＝正式組平均），
 * 對照教練設的推進區間與學員自己的推進速率，判斷是否在合理的曲線上；
 * 再配合推進之後的反應（頂組 RPE、完成組數、恢復數據、拒絕的調整、備註），給下週的推進建議。
 * 推進預設是 MAV 方式：同一個重量照錨定 RPE 擴容，擴到他自己過去的上限才換重量（見 progression-mode）。
 * 教練在週期裡明確設了推進區間時，重量照區間。
 *
 * 不用剩餘次數換算 e1RM（教練的 RPE 量表在 8 以下不是用剩餘次數定義的）。
 * 變化式依動作庫比例折回比賽動作的等效重量。
 * 只產生看法，**不會改課表**；教練決定。純函式，不碰儲存。
 */

export const CURVE = {
  /** 往回看幾週 */
  weeks: 6,
  /** 估個人推進速率最少要幾週有紀錄 */
  minTrendWeeks: 3,
  /** 頂組 RPE 高於目標幾格算超出／低於幾格算還有空間 */
  overRpe: 1,
  underRpe: 1,
  /** 重量變化在這個 % 以內視為持平 */
  flatPct: 0.5,
  /** 完成組數低於這個比例視為沒做完 */
  minCompletion: 0.8,
  /** 恢復數據：和前 3 週平均比 */
  recovery: { hrvDropPct: 7, rhrRiseBpm: 3, sleepDropH: 0.75 },
} as const;

export const CURVE_LIFTS: Lift[] = ["squat", "bench", "deadlift"];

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
  /** 頂組換算的當週估計 1RM（頂組有選 RPE 才有） */
  topE1rm: number | null;
  /** 相對強度：頂組 ÷ 當週估計 1RM（%） */
  relIntensity: number | null;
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
  text: string;
  tone: "good" | "warn" | "info";
}

export interface LiftCurve {
  lift: Lift;
  weeks: CurveWeek[];
  /** 個人推進速率：最大強度的週趨勢（%／週） */
  trend: { ratePct: number; noisePct: number; weeks: number } | null;
  /** 教練在這個週期設的每週推進區間（%）；沒有週期就是 null */
  coachRange: [number, number] | null;
  status: CurveStatus;
  reasons: string[];
  responses: CurveResponse[];
  /** 他自己的推進輪廓（過去的週期） */
  profile: PersonalProfile;
  /** 下週的推進模式（強度推進／擴容／穩住／轉換刺激） */
  mode: ProgressionMode;
  /** 太輕鬆時的另一個選項：降組調強度（不是太輕鬆就 null） */
  concentrate: Concentrate | null;
  /** 下週頂組建議；沒有上週紀錄就是 null */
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
const pct = (to: number, from: number) => round1(((to - from) / from) * 100);
const weeksBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (7 * 86_400_000));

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

function mean(values: (number | null | undefined)[]): number | null {
  const list = values.filter((value): value is number => typeof value === "number" && value > 0);
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
}

/** 這一週與前 3 週比較的恢復數據（只看有填的欄位）。 */
function recoveryResponses(db: Database, studentId: string, week: string): CurveResponse[] {
  const mine = db.readiness.filter((item) => item.studentId === studentId);
  const thisWeek = mine.filter((item) => item.date >= week && item.date <= addDays(week, 6));
  const before = mine.filter((item) => item.date >= addDays(week, -21) && item.date < week);
  const out: CurveResponse[] = [];
  const { hrvDropPct, rhrRiseBpm, sleepDropH } = CURVE.recovery;
  const hrvNow = mean(thisWeek.map((item) => item.hrv));
  const hrvBase = mean(before.map((item) => item.hrv));
  if (hrvNow != null && hrvBase != null) {
    const change = pct(hrvNow, hrvBase);
    out.push(
      change <= -hrvDropPct
        ? { tone: "warn", text: `HRV 比前 3 週平均低 ${Math.abs(change)}%` }
        : { tone: "good", text: `HRV 正常（${change > 0 ? "+" : ""}${change}%）` },
    );
  }
  const rhrNow = mean(thisWeek.map((item) => item.restingHr));
  const rhrBase = mean(before.map((item) => item.restingHr));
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

interface FlatSet {
  week: string;
  rxId: string;
  kg: number;
  reps: number;
  rpe: number;
  targetRpe: number;
}

/**
 * 排 planWeek 那一週的課時，評估前一週（以及往前幾週的曲線）。
 */
export function buildCurveReport(db: Database, studentId: string, planWeek: string): CurveReport {
  const lastWeek = addDays(weekStart(planWeek), -7);
  const firstWeek = addDays(lastWeek, -7 * (CURVE.weeks - 1));
  const lib = libraryFor(db, studentId);
  const days = new Map(db.days.filter((day) => day.studentId === studentId && day.date >= firstWeek && day.date <= addDays(lastWeek, 6)).map((day) => [day.id, day]));
  const rxById = new Map(db.prescriptions.filter((item) => item.studentId === studentId && days.has(item.dayId)).map((item) => [item.id, item]));
  const planCycle = cycleWeekOf(db.cycles, studentId, planWeek);
  const progression = normalizeProgression(planCycle?.cycle.progression);
  // 只有教練在週期裡明確設了推進區間才用；沒設就照 MAV 推進，不套預設的固定 %
  const hasCycle = planCycle?.cycle.progression != null;
  const est = studentE1rm(db, studentId);

  const targetOf = targetRpeResolver(db);
  const student = db.students.find((s) => s.id === studentId);
  const setsByLift = new Map<Lift, FlatSet[]>();
  const rxByLift = new Map<Lift, Map<string, string>>(); // lift -> rxId -> week
  for (const set of db.sets) {
    if (set.studentId !== studentId || !set.isWorking || set.isTest || set.substitute || !(set.loadKg > 0) || !(set.reps >= 1)) continue;
    const rx = rxById.get(set.prescriptionId);
    if (!rx || !rx.isMain) continue;
    const conv = toCompetitionKg(lib, rx.exercise, set.loadKg);
    const lift = conv?.lift ?? liftOf(rx.exercise);
    if (!lift) continue;
    const week = weekStart(days.get(rx.dayId)!.date);
    // Top set 課：第一組正式組是 Top set，其餘是回拉組，各有各的目標 RPE（共用規則，見 rpe-target）。
    const target = targetOf(rx, set);
    const list = setsByLift.get(lift) ?? [];
    // 沿用預設的 RPE 不算進 RPE 偏差，免得被目標值灌水。
    list.push({ week, rxId: rx.id, kg: conv ? conv.kg : set.loadKg, reps: set.reps, rpe: rpeIsPicked(set) ? set.rpe : 0, targetRpe: target });
    setsByLift.set(lift, list);
    (rxByLift.get(lift) ?? rxByLift.set(lift, new Map()).get(lift)!).set(rx.id, week);
  }

  const recovery = recoveryResponses(db, studentId, lastWeek);
  const recoveryWarnings = recovery.filter((item) => item.tone === "warn").length;

  const lifts: LiftCurve[] = [];
  for (const lift of CURVE_LIFTS) {
    const sets = setsByLift.get(lift);
    if (!sets?.length) continue;
    const coachRange = hasCycle ? progression.stepRangePct[lift] : null;

    const weeks: CurveWeek[] = [];
    for (let i = 0; i < CURVE.weeks; i += 1) {
      const week = addDays(firstWeek, 7 * i);
      const list = sets.filter((set) => set.week === week);
      if (!list.length) continue;
      const top = list.reduce((best, set) => (set.kg > best.kg || (set.kg === best.kg && set.rpe > best.rpe) ? set : best), list[0]);
      const topE1rm = top.rpe > 0 ? est.byLift(lift, top.kg, top.reps, top.rpe) : null;
      const gaps = list.filter((set) => set.rpe > 0 && set.targetRpe > 0).map((set) => set.rpe - set.targetRpe);
      const rxIds = new Set(list.map((set) => set.rxId));
      weeks.push({
        weekStart: week,
        maxKg: round1(top.kg),
        topReps: top.reps,
        topRpe: top.rpe > 0 ? top.rpe : null,
        topTargetRpe: top.targetRpe > 0 ? top.targetRpe : null,
        avgKg: round1(list.reduce((sum, set) => sum + set.kg, 0) / list.length),
        workingSets: list.length,
        prescribedSets: [...rxIds].reduce((sum, id) => sum + (rxById.get(id)?.sets ?? 0), 0),
        avgRpeGap: gaps.length ? round1(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) : null,
        topE1rm,
        relIntensity: topE1rm ? Math.round((top.kg / topE1rm) * 100) : null,
      });
    }

    const fit = weeks.length >= CURVE.minTrendWeeks ? trendOf(weeks.map((week) => ({ x: weeksBetween(firstWeek, week.weekStart), kg: week.maxKg }))) : null;
    const trend = fit ? { ...fit, weeks: weeks.length } : null;
    const latest = weeks.find((week) => week.weekStart === lastWeek) ?? null;
    const previous = latest ? [...weeks].reverse().find((week) => week.weekStart < lastWeek) ?? null : null;
    const reasons: string[] = [];
    const responses: CurveResponse[] = [];
    let status: CurveStatus = "no_data";
    let reserveUse = false;

    if (latest) {
      const gap = latest.topRpe != null && latest.topTargetRpe != null ? round1(latest.topRpe - latest.topTargetRpe) : null;
      const dMax = previous ? pct(latest.maxKg, previous.maxKg) : null;
      const dAvg = previous ? pct(latest.avgKg, previous.avgKg) : null;
      const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`;
      if (previous) {
        reasons.push(`最大強度 ${previous.maxKg} → ${latest.maxKg} kg（${signed(dMax!)}%），平均強度 ${previous.avgKg} → ${latest.avgKg} kg（${signed(dAvg!)}%）`);
        if (previous.topReps !== latest.topReps) reasons.push(`頂組次數不同（${previous.topReps} → ${latest.topReps} 下），強度變化包含次數因素`);
        if (coachRange) reasons.push(`你設的推進區間 ${signed(coachRange[0])}～${signed(coachRange[1])}%，平均強度實際 ${signed(dAvg!)}%${dAvg! > coachRange[1] ? "（高於區間）" : dAvg! < coachRange[0] ? "（低於區間）" : "（在區間內）"}`);
      } else {
        reasons.push(`最大強度 ${latest.maxKg} kg，平均強度 ${latest.avgKg} kg（之前幾週沒有紀錄）`);
      }
      if (gap != null) reasons.push(`頂組 ${latest.maxKg}×${latest.topReps} @${latest.topRpe}，目標 @${latest.topTargetRpe}（${signed(gap)}）`);
      if (latest.relIntensity != null) {
        const before = previous?.relIntensity;
        reasons.push(before != null ? `相對強度（頂組 ÷ 當週估計 1RM）${before}% → ${latest.relIntensity}%` : `相對強度（頂組 ÷ 當週估計 1RM）${latest.relIntensity}%`);
      }
      if (previous?.topE1rm != null && latest.topE1rm != null && dMax != null && dMax > CURVE.flatPct) {
        reserveUse = latest.topE1rm <= previous.topE1rm;
        reasons.push(reserveUse ? `加重 ${dMax}% 但估計 1RM 沒有上升（${previous.topE1rm} → ${latest.topE1rm} kg），是在用掉儲備` : `加重 ${dMax}% 後估計 1RM ${previous.topE1rm} → ${latest.topE1rm} kg，是真的變強`);
      }
      if (trend) reasons.push(`個人推進速率 ${signed(trend.ratePct)}%／週（${trend.weeks} 週，波動 ±${trend.noisePct}%）`);

      const rpeRise = previous && latest.topRpe != null && previous.topRpe != null ? latest.topRpe - previous.topRpe : null;
      const recent = weeks.slice(-3);
      // 重量持平但組數在長＝在同一個重量擴容（MAV 推進），不算停滯
      const flatRun = recent.length === 3 && recent.every((week, index) => index === 0 || pct(week.maxKg, recent[index - 1].maxKg) <= CURVE.flatPct) && recent[2].workingSets <= recent[0].workingSets;
      if (dMax != null && dMax <= CURVE.flatPct && rpeRise != null && rpeRise >= 1) {
        status = "fatigue";
        reasons.push(`重量沒有增加，頂組 RPE 卻比前一週高 ${rpeRise}`);
      } else if (gap != null && gap >= CURVE.overRpe) {
        status = "over";
      } else if (flatRun && (gap == null || gap >= 0)) {
        status = "stall";
        reasons.push("最大強度連續 3 週沒有上升，組數也沒有增加");
      } else if (gap != null && gap <= -CURVE.underRpe) {
        status = "room";
      } else {
        status = "on_track";
      }

      if (latest.prescribedSets > 0) {
        const done = latest.workingSets;
        responses.push(done / latest.prescribedSets < CURVE.minCompletion ? { tone: "warn", text: `正式組只完成 ${done}／${latest.prescribedSets} 組` } : { tone: "good", text: `正式組完成 ${done}／${latest.prescribedSets} 組` });
      }
      if (latest.avgRpeGap != null && Math.abs(latest.avgRpeGap) >= 0.5) {
        responses.push({ tone: latest.avgRpeGap > 0 ? "warn" : "info", text: `正式組平均比目標 RPE ${latest.avgRpeGap > 0 ? "高" : "低"} ${Math.abs(latest.avgRpeGap)}` });
      }
      if (previous && dMax != null && dMax > CURVE.flatPct && gap != null) {
        responses.push(gap <= 0.5 ? { tone: "good", text: `加重 ${dMax}% 後頂組仍在目標 RPE，吸收良好` } : { tone: "warn", text: `加重 ${dMax}% 後頂組超出目標 ${gap}` });
      }
      const rxIds = new Set([...(rxByLift.get(lift) ?? new Map()).entries()].filter(([, week]) => week === lastWeek).map(([id]) => id));
      const rejected = db.adjustments.filter((item) => item.studentId === studentId && item.status === "rejected" && rxIds.has(item.prescriptionId)).length;
      if (rejected) responses.push({ tone: "warn", text: `學員拒絕了 ${rejected} 次調整建議` });
      const dayIds = new Set([...rxIds].map((id) => rxById.get(id)?.dayId));
      for (const day of db.days) {
        if (dayIds.has(day.id) && day.studentNote?.trim()) responses.push({ tone: "info", text: `學員備註 ${day.date.slice(5).replace("-", "/")}：${day.studentNote.trim().slice(0, 40)}` });
      }
    }

    const until = addDays(lastWeek, 6);
    const profile = personalProfile(db, studentId, lift, until, planCycle?.cycle.id);
    const warnings = responses.filter((item) => item.tone === "warn").length + recoveryWarnings;
    const run = latest ? currentRun(db, studentId, lift, lastWeek, until) : null;
    const mode = decideMode({
      status,
      profile,
      cycleWeek: planCycle?.weekNo ?? null,
      run,
      warnings,
      reserveUse,
    });
    const step = loadStepFor(student, lift);
    const concentrate = latest && latest.topRpe != null && latest.topTargetRpe != null
      ? decideConcentrate({
        status,
        mode,
        profile,
        warnings,
        top: { kg: latest.maxKg, reps: latest.topReps, rpe: latest.topRpe, targetRpe: latest.topTargetRpe },
        avgRpeGap: latest.avgRpeGap,
        nowSets: run?.sets.at(-1) ?? null,
        rpeTargetKg: latest.topE1rm ? loadByTable(tableFor(student, lift).grid, latest.topE1rm, latest.topReps, latest.topTargetRpe, step) : null,
        step,
      })
      : null;

    let suggestion: LiftCurve["suggestion"] = null;
    if (latest) {
      let ratePct: number;
      let basis: string;
      if (coachRange) {
        // 有教練區間：在區間裡挑位置（空間大 → 上緣；正常 → 中間；要維持 → 下緣）。
        const mid = (coachRange[0] + coachRange[1]) / 2;
        switch (status) {
          case "room":
            ratePct = coachRange[1];
            basis = "頂組低於目標，取你設的區間上緣";
            break;
          case "on_track":
            ratePct = round1(mid);
            basis = "頂組在目標，取你設的區間中間";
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
          ratePct = Math.max(coachRange[0], round1(ratePct / 2));
          basis += `；推進後的反應與恢復有 ${warnings} 項警示，減半`;
        }
        if (ratePct < coachRange[0]) {
          ratePct = coachRange[0];
          basis += `；你設的區間下限是 ${coachRange[0] > 0 ? "+" : ""}${coachRange[0]}%`;
        }
      } else {
        // 沒有教練區間：MAV 推進。擴容時重量不動；換重量時加多少用他自己的幅度；沒有他自己的資料就由教練決定。
        ratePct = mode.ratePct ?? 0;
        basis = mode.reasons.at(-1) ?? "";
        if (mode.ratePct === null) basis = "重量先不動；" + basis;
      }
      suggestion = { loadKg: roundPlate(latest.maxKg * (1 + ratePct / 100), step), ratePct: round1(ratePct), reps: latest.topReps, targetRpe: latest.topTargetRpe, basis };
    }

    lifts.push({ lift, weeks, trend, coachRange, status, reasons, responses, profile, mode, concentrate, suggestion });
  }
  return { weekStart: lastWeek, recovery, lifts };
}

export { LIFT_LABEL };
