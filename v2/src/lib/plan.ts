import { addDays, isDateKey, weekStart } from "@/lib/dates";
import { newId } from "@/lib/db";
import type { Database, Day, Effort, Prescription } from "@/lib/types";

export interface PlanItemInput {
  exercise: string; isMain: boolean; sets: number; reps: number; targetRpe: number;
  /** 輔助項才能用 rir／mrs；主項一律 rpe */
  effort: Effort; targetRir?: number;
  loadMinKg: number; loadMaxKg: number; plannedKg: number;
  volumeMode: "anchored" | "capacity" | "unlimited"; maxExtraSets: number; note: string;
  /** 只有主項可以是 topset；sets 含 Top set 本身，所以至少 2 組 */
  scheme?: "straight" | "topset"; topSetReps?: number; backoffPct?: number; backoffRpe?: number;
  warmup?: string;
  /** 畫面帶回來的原本動作 id：調換順序時靠它認出是哪個動作（已記錄的組跟著走）；不會存進資料 */
  id?: string;
}
export interface PlanDayInput { date: string; title: string; isD2: boolean; items: PlanItemInput[] }

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 驗證整週輸入。回傳逐條錯誤，不會默默略過。 */
export function parsePlan(raw: unknown, week: string): { days: PlanDayInput[]; errors: string[] } {
  const errors: string[] = [];
  const days: PlanDayInput[] = [];
  if (!Array.isArray(raw)) return { days, errors: ["days 必須是陣列"] };
  const seen = new Set<string>();
  raw.forEach((d, i) => {
    const label = `第 ${i + 1} 天`;
    const o = (d ?? {}) as Record<string, unknown>;
    if (!isDateKey(o.date)) { errors.push(`${label}：日期格式錯誤`); return; }
    if (weekStart(o.date) !== week) { errors.push(`${label}：${o.date} 不在這一週`); return; }
    if (seen.has(o.date)) { errors.push(`${label}：${o.date} 重複`); return; }
    seen.add(o.date);
    // 標題選填：D 幾由該週訓練日順序自動編號，標題只是教練自訂名稱，空白沒關係
    const title = typeof o.title === "string" ? o.title.trim() : "";
    if (!Array.isArray(o.items) || o.items.length === 0) { errors.push(`${label}：至少要有一個動作`); return; }
    const items: PlanItemInput[] = [];
    o.items.forEach((it, j) => {
      const x = (it ?? {}) as Record<string, unknown>;
      const where = `${o.date} 第 ${j + 1} 個動作`;
      const exercise = typeof x.exercise === "string" ? x.exercise.trim().slice(0, 60) : "";
      if (!exercise) return void errors.push(`${where}：缺動作名稱`);
      if (!isNum(x.sets) || !Number.isInteger(x.sets) || x.sets < 1 || x.sets > 20) return void errors.push(`${where}：組數需是 1–20 的整數`);
      if (!isNum(x.reps) || !Number.isInteger(x.reps) || x.reps < 1 || x.reps > 100) return void errors.push(`${where}：次數需是 1–100 的整數`);
      const isMain = x.isMain === true;
      const effort: Effort = !isMain && (x.effort === "rir" || x.effort === "mrs") ? x.effort : "rpe";
      let targetRpe = isNum(x.targetRpe) ? x.targetRpe : NaN;
      let targetRir: number | undefined;
      if (effort === "rpe") {
        if (!(targetRpe >= 4 && targetRpe <= 10) || Math.round(targetRpe * 2) !== targetRpe * 2) return void errors.push(`${where}：目標 RPE 需在 4 至 10（以 0.5 為單位）`);
      } else if (effort === "rir") {
        if (!isNum(x.targetRir) || !Number.isInteger(x.targetRir) || x.targetRir < 0 || x.targetRir > 10) return void errors.push(`${where}：目標 RIR 需是 0–10 的整數`);
        targetRir = x.targetRir; targetRpe = 10 - x.targetRir;
      } else {
        targetRpe = 10; // MRS：做到技術力竭
      }
      // 輔助項不設重量區間（學員只要記錄）；主項才要區間
      const min = isNum(x.loadMinKg) ? x.loadMinKg : isMain ? NaN : 0, max = isNum(x.loadMaxKg) ? x.loadMaxKg : isMain ? NaN : 0;
      if (!(min >= 0) || !(max >= min) || max > 700) return void errors.push(`${where}：重量區間不正確（下限 ≤ 上限，0–700 kg）`);
      const planned = isNum(x.plannedKg) ? x.plannedKg : (min + max) / 2;
      if (planned < min || planned > max) return void errors.push(`${where}：建議重量 ${planned} kg 不在區間 ${min}～${max} kg 之間，請一併調整區間`);
      const mode: "anchored" | "capacity" | "unlimited" = x.volumeMode === "capacity" ? "capacity" : x.volumeMode === "unlimited" ? "unlimited" : "anchored";
      const extra = mode === "capacity" && isNum(x.maxExtraSets) ? Math.max(0, Math.min(10, Math.floor(x.maxExtraSets))) : 0;
      // Top set：只有主項；第 1 組是 Top set（次數 topSetReps，重量在區間內），其餘組為回拉組（次數 reps，重量 = Top × backoffPct）
      let topset: { scheme: "topset"; topSetReps: number; backoffPct: number; backoffRpe: number } | null = null;
      if (isMain && x.scheme === "topset") {
        if (x.sets < 2) return void errors.push(`${where}：Top set 至少要 2 組（1 組 Top set ＋ 回拉）`);
        const topSetReps = isNum(x.topSetReps) ? x.topSetReps : NaN;
        const backoffPct = isNum(x.backoffPct) ? x.backoffPct : NaN;
        if (!Number.isInteger(topSetReps) || topSetReps < 1 || topSetReps > 10) return void errors.push(`${where}：Top set 次數需是 1–10 的整數`);
        if (!(backoffPct >= 50 && backoffPct <= 100)) return void errors.push(`${where}：回拉百分比需在 50–100`);
        // 回拉 RPE 沒填就沿用目標 RPE；填了要在 4 至 10（以 0.5 為單位）
        const backoffRpe = x.backoffRpe === undefined || x.backoffRpe === null || x.backoffRpe === "" ? targetRpe : Number(x.backoffRpe);
        if (!(backoffRpe >= 4 && backoffRpe <= 10) || Math.round(backoffRpe * 2) !== backoffRpe * 2) return void errors.push(`${where}：回拉目標 RPE 需在 4 至 10（以 0.5 為單位）`);
        topset = { scheme: "topset", topSetReps, backoffPct: Math.round(backoffPct), backoffRpe };
      }
      items.push({
        exercise, isMain, sets: x.sets, reps: x.reps, targetRpe, effort, ...(targetRir !== undefined ? { targetRir } : {}),
        loadMinKg: min, loadMaxKg: max, plannedKg: planned, volumeMode: mode, maxExtraSets: extra,
        note: typeof x.note === "string" ? x.note.trim().slice(0, 300) : "",
        warmup: typeof x.warmup === "string" ? x.warmup.trim().slice(0, 300) : "",
        ...(topset ?? { scheme: "straight" as const }),
        ...(typeof x.id === "string" && x.id ? { id: x.id.slice(0, 80) } : {}),
      });
    });
    days.push({ date: o.date, title: title.slice(0, 40), isD2: o.isD2 === true, items });
  });
  return { days, errors };
}

/**
 * 以整週覆寫該學員的課表。已有紀錄的動作不能被換掉或刪掉（會讓紀錄對不上），
 * 有違反就整批不寫，回傳原因。
 */
export function applyPlan(
  db: Database, studentId: string, week: string, days: PlanDayInput[], weekNo: number,
  opts: { partial?: boolean; deleteDates?: string[] } = {},
): string[] {
  const inWeek = (date: string) => date >= week && date <= addDays(week, 6);
  // 整週儲存：本週沒列出的天會被移除。部分儲存：只動列出的那幾天（以及要刪的天），其他天不動。
  const touched = new Set([...days.map((d) => d.date), ...(opts.deleteDates ?? [])]);
  const oldDays = db.days.filter((d) => d.studentId === studentId && inWeek(d.date) && (!opts.partial || touched.has(d.date)));
  const logged = (rxId: string) => db.sets.some((s) => s.prescriptionId === rxId);

  const errors: string[] = [];
  const next: { day: Day; rx: Prescription[] }[] = [];
  const keptRx = new Set<string>();

  for (const input of days) {
    const old = oldDays.find((d) => d.date === input.date);
    // 改課只改教練管的欄位；學員已經寫的筆記、完成、沒練、感覺和 session RPE 要留著
    const day: Day = {
      ...(old ?? {}),
      id: old?.id ?? newId("day"), studentId, date: input.date, title: input.title, weekNo, isD2: input.isD2,
    };
    const oldRx = old ? db.prescriptions.filter((p) => p.dayId === old.id).sort((a, b) => a.order - b.order) : [];
    // 對應原本的動作：有帶 id 就照 id（調換順序時已記錄的組跟著動作走）；
    // 沒帶 id 的先找同名、還沒被認走的動作，再退回同一個位置（舊的做法，例如匯入、複製）
    const claimed = new Set<string>();
    const byId = new Map(oldRx.map((p) => [p.id, p]));
    const matched = input.items.map((item) => {
      const hit = item.id ? byId.get(item.id) : undefined;
      if (hit && !claimed.has(hit.id)) { claimed.add(hit.id); return hit; }
      return undefined;
    });
    input.items.forEach((item, order) => {
      if (matched[order]) return;
      const same = oldRx.find((p) => !claimed.has(p.id) && p.exercise === item.exercise);
      const pos = oldRx[order];
      const prev = same ?? (pos && !claimed.has(pos.id) && !matched.some((m) => m?.id === pos.id) ? pos : undefined);
      if (prev) { claimed.add(prev.id); matched[order] = prev; }
    });
    const rx = input.items.map((withId, order): Prescription => {
      const item = { ...withId };
      delete item.id;
      const prev = matched[order];
      if (prev && logged(prev.id)) {
        if (prev.exercise !== item.exercise) errors.push(`${input.date} 第 ${order + 1} 個動作「${prev.exercise}」已有紀錄，不能換成「${item.exercise}」`);
        keptRx.add(prev.id);
      }
      return { id: prev?.id ?? newId("rx"), dayId: day.id, studentId, order, ...item };
    });
    next.push({ day, rx });
  }
  for (const old of oldDays) {
    for (const p of db.prescriptions.filter((x) => x.dayId === old.id)) {
      if (logged(p.id) && !keptRx.has(p.id)) errors.push(`${old.date}「${p.exercise}」已有紀錄，不能刪除`);
    }
  }
  if (errors.length) return errors;

  const oldIds = new Set(oldDays.map((d) => d.id));
  const oldRxIds = new Set(db.prescriptions.filter((p) => oldIds.has(p.dayId)).map((p) => p.id));
  db.days = db.days.filter((d) => !oldIds.has(d.id)).concat(next.map((n) => n.day));
  db.prescriptions = db.prescriptions.filter((p) => !oldIds.has(p.dayId)).concat(next.flatMap((n) => n.rx));
  const live = new Set(db.prescriptions.map((p) => p.id));
  db.adjustments = db.adjustments.filter((a) => !oldRxIds.has(a.prescriptionId) || live.has(a.prescriptionId));
  return [];
}
