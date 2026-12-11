import { liftOf, LIFT_LABEL, type Lift } from "@/lib/analytics";
import { cycleWeekOf } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { blockEnd } from "@/lib/development";
import { findDef, libraryFor } from "@/lib/exercise-library";
import { loadStepFor, roundToStep } from "@/lib/load-step";
import type { PlanDayInput, PlanItemInput } from "@/lib/plan";
import { MODE_LABEL } from "@/lib/progression-mode";
import { buildCurveReport } from "@/lib/progression-curve";
import { rpeAccuracy } from "@/lib/rpe-accuracy";
import type { Database, Prescription } from "@/lib/types";

/**
 * 下週課表草稿：把上週課表複製過來，再依每個主項的推進模式（MAV 推進）與教材邊界做「一個」調整。
 * 一次只動一個變數：換重量（組數回到起點）、或擴組數，不會同時加重又加組。
 * 草稿只在教練按「採用」時才寫進課表，而且教練可以逐項取消；系統不會自動發給學員。純函式。
 */

export interface DraftChange {
  id: string;
  lift: Lift;
  kind: "weight" | "sets";
  title: string;
  /** 例：「116.25～117.5 kg」 */
  from: string;
  to: string;
  reasons: string[];
}

export interface DraftKept { lift: Lift; mode: string; reasons: string[] }

export interface WeekDraft {
  weekNo: number;
  changes: DraftChange[];
  kept: DraftKept[];
  warnings: string[];
  days: PlanDayInput[];
}

export type DraftResult = { ok: true; draft: WeekDraft } | { ok: false; reason: string; status: number };

const inWeek = (d: string, ws: string) => d >= ws && d <= addDays(ws, 6);
const range = (it: Pick<PlanItemInput, "loadMinKg" | "loadMaxKg">) => (it.loadMinKg === it.loadMaxKg ? `${it.loadMaxKg} kg` : `${it.loadMinKg}～${it.loadMaxKg} kg`);

/** 目標週落在哪個橋接區塊（教材：橋接不是訓練，不調整）。 */
function bridgeAt(db: Database, studentId: string, week: string): boolean {
  const plan = db.students.find((s) => s.id === studentId)?.development;
  return !!plan?.blocks.some((b) => b.kind === 1 && !b.done && b.startWeek <= week && week < blockEnd(b));
}

function copyItem(rx: Prescription): PlanItemInput {
  return {
    exercise: rx.exercise, isMain: rx.isMain, sets: rx.sets, reps: rx.reps, targetRpe: rx.targetRpe,
    effort: rx.effort ?? "rpe", ...(rx.targetRir !== undefined ? { targetRir: rx.targetRir } : {}),
    loadMinKg: rx.loadMinKg, loadMaxKg: rx.loadMaxKg, plannedKg: rx.plannedKg,
    volumeMode: rx.volumeMode, maxExtraSets: rx.maxExtraSets, note: rx.note,
    scheme: rx.scheme ?? "straight", warmup: rx.warmup ?? "",
    ...(rx.scheme === "topset" ? { topSetReps: rx.topSetReps, backoffPct: rx.backoffPct, backoffRpe: rx.backoffRpe ?? rx.targetRpe } : {}),
  };
}

/** skip：教練取消的項目 id（只影響 days，不影響 changes 的內容）。 */
export function buildWeekDraft(db: Database, studentId: string, weekRaw: string, today: string, skip: string[] = []): DraftResult {
  const target = weekStart(weekRaw);
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return { ok: false, reason: "找不到學員", status: 404 };
  const hit = cycleWeekOf(db.cycles, studentId, target);
  if (!hit) return { ok: false, reason: "這一週不在任何訓練週期內", status: 400 };
  if (hit.weekNo === 1) return { ok: false, reason: "週期第 1 週沒有上一週可以參考，請直接排課", status: 400 };
  if (db.days.some((d) => d.studentId === studentId && inWeek(d.date, target))) return { ok: false, reason: "這一週已經有課表，不會覆蓋", status: 409 };
  const source = addDays(target, -7);
  const sourceDays = db.days.filter((d) => d.studentId === studentId && inWeek(d.date, source)).sort((a, b) => a.date.localeCompare(b.date));
  if (!sourceDays.length) return { ok: false, reason: "上一週沒有課表可以參考", status: 400 };

  const days: PlanDayInput[] = sourceDays.map((sd) => ({
    date: addDays(sd.date, 7), title: sd.title, isD2: sd.isD2,
    items: db.prescriptions.filter((p) => p.dayId === sd.id).sort((a, b) => a.order - b.order).map(copyItem),
  }));

  const warnings: string[] = [];
  const report = buildCurveReport(db, studentId, target);
  for (const r of report.recovery) if (r.tone === "warn") warnings.push(r.text);
  const sleep = db.readiness.filter((r) => r.studentId === studentId && r.date > addDays(today, -4) && r.date <= today && r.sleepHours !== null).map((r) => r.sleepHours as number);
  if (sleep.length >= 2) {
    const avg = sleep.reduce((a, b) => a + b, 0) / sleep.length;
    if (avg < 5.5) warnings.push(`最近 ${sleep.length} 天平均只睡 ${Math.round(avg * 10) / 10} 小時：睡眠低於 5 小時當天建議改不練、5–6 小時改輕訓。`);
  }

  if (bridgeAt(db, studentId, target)) {
    warnings.unshift("這一週在橋接區塊：橋接是清創與康復，不是訓練，所以只原樣複製、不做任何調整。");
    return { ok: true, draft: { weekNo: hit.weekNo, changes: [], kept: [], warnings, days } };
  }

  const lib = libraryFor(db, studentId);
  const rpe = rpeAccuracy(db, studentId, today);
  const changes: DraftChange[] = [];
  const kept: DraftKept[] = [];

  for (const curve of report.lifts) {
    const lift = curve.lift;
    // 每個項目只動「最重那一天」的主項（錨定重量所在的那一組課）
    let anchor: { day: PlanDayInput; item: PlanItemInput; ratio: number } | null = null;
    for (const day of days) for (const item of day.items) {
      if (!item.isMain) continue;
      const def = findDef(lib, item.exercise);
      const l = def?.track ? def.lift : liftOf(item.exercise);
      if (l !== lift) continue;
      const ratio = def?.track && def.ratio > 0 ? def.ratio : 1;
      if (!anchor || item.loadMaxKg / ratio > anchor.item.loadMaxKg / anchor.ratio) anchor = { day, item, ratio };
    }
    if (!anchor) continue;
    const label = LIFT_LABEL[lift];
    const mode = curve.mode;
    const keep = (why: string[]) => kept.push({ lift, mode: MODE_LABEL[mode.kind], reasons: [...mode.reasons, ...why] });

    const acc = rpe.find((r) => r.lift === lift);
    if (acc && Math.abs(acc.diff) > 0.5 && (mode.kind === "intensity" || mode.kind === "volume")) {
      keep([`近 4 週回報 RPE 與課表差 ${acc.diff > 0 ? "+" : ""}${acc.diff}，RPE 回報還不穩，先不要加（RPE 不穩時，先不要加重量）`]);
      continue;
    }

    const it = anchor.item;
    const step = loadStepFor(student, lift);
    if (mode.kind === "intensity" && curve.suggestion && mode.ratePct !== null) {
      const s = curve.suggestion;
      const kg = roundToStep(s.loadKg * anchor.ratio, step);
      if (kg <= it.loadMaxKg) { keep(["建議重量沒有比上週課表高，維持原樣"]); continue; }
      const id = `${lift}:weight`;
      const from = range(it);
      const next = { ...it };
      next.loadMinKg = Math.max(0, roundToStep(kg - step, step));
      next.loadMaxKg = kg;
      next.plannedKg = roundToStep((next.loadMinKg + kg) / 2, step);
      if (s.targetRpe != null) next.targetRpe = s.targetRpe;
      const reasons = [...mode.reasons];
      if (mode.sets && it.scheme !== "topset") {
        next.sets = mode.sets.min;
        if (mode.sets.max !== null) { next.volumeMode = "capacity"; next.maxExtraSets = Math.max(0, mode.sets.max - mode.sets.min); }
        reasons.push(`換重量後組數回到起點 ${mode.sets.min} 組重新擴（同一件事，不算兩個變數）`);
      }
      changes.push({ id, lift, kind: "weight", title: `${label}：換重量`, from, to: range(next), reasons });
      if (!skip.includes(id)) Object.assign(it, next);
    } else if (mode.kind === "volume" && mode.sets) {
      if (it.scheme === "topset") { keep(["這個主項是 Top set 課型，組數請自己調"]); continue; }
      const id = `${lift}:sets`;
      const from = `${it.sets} 組${it.volumeMode === "capacity" ? `（可加到 ${it.sets + it.maxExtraSets} 組）` : ""}`;
      const next = { ...it, sets: mode.sets.min, volumeMode: "capacity" as const, maxExtraSets: mode.sets.max !== null ? Math.max(1, mode.sets.max - mode.sets.min) : 1 };
      changes.push({ id, lift, kind: "sets", title: `${label}：擴組數（重量不動）`, from, to: `最少 ${next.sets} 組、可加到 ${next.sets + next.maxExtraSets} 組`, reasons: mode.reasons });
      if (!skip.includes(id)) Object.assign(it, next);
    } else {
      keep([]);
    }
  }
  return { ok: true, draft: { weekNo: hit.weekNo, changes, kept, warnings, days } };
}
