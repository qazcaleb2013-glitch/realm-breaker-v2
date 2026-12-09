import {
  evaluateSession,
  type AdjustmentDraft,
  type EvaluateInput,
} from "@/lib/rules";
import { newId } from "@/lib/db";
import type { Adjustment, Database, Prescription } from "@/lib/types";

export function toEvaluateInput(db: Database, rx: Prescription): EvaluateInput {
  const day = db.days.find((d) => d.id === rx.dayId);
  const sets = db.sets
    .filter((s) => s.prescriptionId === rx.id)
    .map((s) => ({
      setNo: s.setNo, isWorkingSet: s.isWorking, loadKg: s.loadKg,
      reps: s.reps, rpe: s.rpe, qualityOk: null,
    }));

  // 上一堂同名動作的最重正式組，當作「上次重量」
  const priorDates = db.days
    .filter((d) => d.studentId === rx.studentId && day && d.date < day.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  let previousLoadKg: number | null = null;
  for (const d of priorDates) {
    const prior = db.prescriptions.find((p) => p.dayId === d.id && p.exercise === rx.exercise);
    if (!prior) continue;
    const loads = db.sets
      .filter((s) => s.prescriptionId === prior.id && s.isWorking)
      .map((s) => s.loadKg);
    if (loads.length) { previousLoadKg = Math.max(...loads); break; }
  }

  const acceptedEarlyStop = db.adjustments.some(
    (a) => a.prescriptionId === rx.id && a.draft.ruleId === "R-SD-STOP" && a.status === "accepted",
  );

  return {
    prescription: {
      id: rx.id, exercise: rx.exercise, isMainLift: rx.isMain, defaultSets: rx.sets,
      reps: rx.reps, loadRangeMinKg: rx.loadMinKg, loadRangeMaxKg: rx.loadMaxKg,
      maxExtraSets: rx.maxExtraSets, volumeMode: rx.volumeMode, scheme: "standard",
      targetRpe: rx.targetRpe, plannedLoadKg: rx.plannedKg,
    },
    sets,
    readinessAvg: null,
    previousLoadKg,
    isD2Day: day?.isD2 ?? false,
    acceptedEarlyStop,
  };
}

/**
 * 重新計算一個動作的調整建議，同步到 db.adjustments。
 * 同一條規則已經有紀錄就更新內容、保留學員的接受／拒絕；規則不再成立的未處理建議移除。
 */
export function syncAdjustments(db: Database, rx: Prescription, now = new Date()): Adjustment[] {
  // RIR／MRS 的輔助項只要紀錄，不套用依 RPE 設計的規則
  // Top set 的第 1 組和回拉組不能用同一套 RPE 規則判斷；先不自動建議，由教練決定
  if ((rx.effort ?? "rpe") !== "rpe" || rx.scheme === "topset") {
    db.adjustments = db.adjustments.filter((a) => a.prescriptionId !== rx.id);
    return [];
  }
  const drafts: AdjustmentDraft[] = evaluateSession(toEvaluateInput(db, rx));
  const existing = db.adjustments.filter((a) => a.prescriptionId === rx.id);
  const keep = new Set<string>();

  for (const draft of drafts) {
    const found = existing.find((a) => a.draft.ruleId === draft.ruleId);
    if (found) {
      found.draft = draft;
      keep.add(found.id);
    } else {
      const created: Adjustment = {
        id: newId("adj"), studentId: rx.studentId, dayId: rx.dayId, prescriptionId: rx.id,
        draft, status: "open", createdAt: now.toISOString(), coachReply: "",
      };
      db.adjustments.push(created);
      keep.add(created.id);
    }
  }
  db.adjustments = db.adjustments.filter(
    (a) => a.prescriptionId !== rx.id || keep.has(a.id) || a.status !== "open",
  );
  return db.adjustments.filter((a) => a.prescriptionId === rx.id);
}
