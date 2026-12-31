import { dynamicPlan, decisionsFor, type AdjustItem, type DynamicPlan } from "@/lib/dynamic-adjust";
import { validatePrescriptionLoadKg } from "@/lib/input-validation";
import type { AdjustDecision, Database } from "@/lib/types";

/** API 回給畫面的內容：建議 + 教練今天的決定。 */
export interface AdjustView {
  plan: DynamicPlan | null;
  decisions: AdjustDecision[];
}

export function adjustView(db: Database, studentId: string, today: string): AdjustView {
  const plan = dynamicPlan(db, studentId, today);
  return { plan, decisions: plan ? decisionsFor(db, studentId, plan.dayId, today) : [] };
}

export interface DecisionInput {
  prescriptionId: string;
  action: "accept" | "keep" | "custom" | "clear";
  optionId?: string;
  /** accept 時：教練畫面上看到的重量，跟現在算的不一樣就請教練重看 */
  seenLoadKg?: number | null;
  /** custom 時教練指定的重量 */
  loadKg?: number | null;
}

type Outcome = { error: string; status: number } | { decision: AdjustDecision | null };

/** 把教練的決定寫進 db.adjustDecisions。處方、紀錄一律不動。建議值一律由伺服器重算，不收前端給的數字。 */
export function applyDecision(db: Database, coachId: string, studentId: string, input: DecisionInput, today: string, newDecisionId: () => string): Outcome {
  if (!db.students.some((s) => s.id === studentId && s.coachId === coachId)) return { error: "找不到學員", status: 404 };
  const rx = db.prescriptions.find((p) => p.id === input.prescriptionId && p.studentId === studentId);
  if (!rx) return { error: "找不到這個動作", status: 404 };
  const others = (db.adjustDecisions ?? []).filter((d) => !(d.prescriptionId === rx.id && d.date === today));
  if (input.action === "clear") {
    db.adjustDecisions = others;
    return { decision: null };
  }
  const plan = dynamicPlan(db, studentId, today);
  const item: AdjustItem | undefined = plan?.items.find((i) => i.prescriptionId === rx.id);
  if (!plan || !item) return { error: "這個動作今天沒有可決定的建議", status: 409 };

  const original = { loadKg: item.baseKg, sets: item.original.sets, reps: item.original.reps, targetRpe: item.original.targetRpe, skipTop: false };
  let chosen: Pick<AdjustDecision, "loadKg" | "sets" | "reps" | "targetRpe" | "skipTop">;
  let optionId: string | null = null;
  if (input.action === "accept") {
    const option = item.options.find((o) => o.id === input.optionId);
    if (!option || (input.seenLoadKg !== undefined && input.seenLoadKg !== option.loadKg)) return { error: "建議已經更新，請看過新的內容再決定", status: 409 };
    optionId = option.id;
    chosen = { loadKg: option.loadKg, sets: option.sets, reps: option.reps, targetRpe: option.targetRpe, skipTop: option.skipTop };
  } else if (input.action === "keep") {
    chosen = original;
  } else {
    const kg = input.loadKg;
    if (typeof kg !== "number" || !Number.isFinite(kg) || kg < 0 || kg > 700) return { error: "重量需在 0 到 700 kg 之間", status: 400 };
    const bad = validatePrescriptionLoadKg(kg, rx.isMain);
    if (bad) return { error: bad, status: 400 };
    chosen = { ...original, loadKg: kg };
  }
  const decision: AdjustDecision = {
    id: newDecisionId(), studentId, dayId: plan.dayId, prescriptionId: rx.id, date: today, action: input.action, optionId, ...chosen,
    basePlannedKg: rx.plannedKg, baseSets: rx.sets, coachId, decidedAt: new Date().toISOString(),
  };
  db.adjustDecisions = [...others, decision];
  return { decision };
}
