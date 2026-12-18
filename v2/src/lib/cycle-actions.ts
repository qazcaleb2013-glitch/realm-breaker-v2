import { cycleEnd, MAX_CYCLE_WEEKS } from "@/lib/cycles";
import { addDays, weekStart } from "@/lib/dates";
import { applyPlan, type PlanDayInput } from "@/lib/plan";
import type { Database, Prescription } from "@/lib/types";

export interface CopyWeekResult { error?: string; status?: number; saved?: number }

const inWeek = (d: string, ws: string) => d >= ws && d <= addDays(ws, 6);

/**
 * 複製上一週到 target 這一週（target 必須是空的）：訓練日與動作原樣複製，
 * 重量、組數、次數、RPE、強度區間全部維持，不替教練加重。
 * 「複製上一週」與「延長一週」共用這一份，不要各寫一份。
 */
/**
 * fillEmpty：這週已經有課時，只把上一週有、這週那天還空著的天補過來；已經排好的天完全不動。
 * 沒有 fillEmpty 時維持原本規則：這週有任何課就不複製。
 */
export function copyWeekForward(db: Database, studentId: string, target: string, weekNo: number, opts: { fillEmpty?: boolean } = {}): CopyWeekResult {
  const taken = new Set(db.days.filter((d) => d.studentId === studentId && inWeek(d.date, target)).map((d) => d.date));
  if (taken.size > 0 && !opts.fillEmpty) {
    return { error: "這一週已經有課表，不會覆蓋", status: 409 };
  }
  // 週期第 1 週：上一週屬於舊週期，往前找最近一週有課的（最多 8 週）當來源，把舊週期最後一週帶進新週期。
  let source = addDays(target, -7);
  if (weekNo === 1) {
    for (let i = 0; i < 8 && !db.days.some((d) => d.studentId === studentId && inWeek(d.date, source)); i++) source = addDays(source, -7);
  }
  const shift = Math.round((Date.parse(`${target}T00:00:00Z`) - Date.parse(`${source}T00:00:00Z`)) / 86400000);
  const sourceDays = db.days
    .filter((d) => d.studentId === studentId && inWeek(d.date, source))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sourceDays.length === 0) return { error: "上一週沒有課表可以複製", status: 400 };

  const rxOf = (dayId: string): Prescription[] =>
    db.prescriptions.filter((p) => p.dayId === dayId).sort((a, b) => a.order - b.order);
  const days: PlanDayInput[] = sourceDays.filter((sd) => !taken.has(addDays(sd.date, shift))).map((sd) => ({
    date: addDays(sd.date, shift), title: sd.title, isD2: sd.isD2,
    items: rxOf(sd.id).map((rx) => ({
      exercise: rx.exercise, isMain: rx.isMain, sets: rx.sets, reps: rx.reps, targetRpe: rx.targetRpe,
      effort: rx.effort ?? "rpe", ...(rx.targetRir !== undefined ? { targetRir: rx.targetRir } : {}),
      loadMinKg: rx.loadMinKg, loadMaxKg: rx.loadMaxKg, plannedKg: rx.plannedKg,
      volumeMode: rx.volumeMode, maxExtraSets: rx.maxExtraSets, note: rx.note,
      scheme: rx.scheme ?? "straight",
      warmup: rx.warmup ?? "",
      ...(rx.scheme === "topset" ? { topSetReps: rx.topSetReps, backoffPct: rx.backoffPct, backoffRpe: rx.backoffRpe ?? rx.targetRpe } : {}),
    })),
  }));

  if (days.length === 0) return { error: "上一週有課的那幾天，這週都已經排好了，沒有空的天可以補", status: 409 };
  // 部分儲存：只寫這幾天，這週其他天不動
  const errors = applyPlan(db, studentId, target, days, weekNo, { partial: true });
  if (errors.length) return { error: errors.join("；"), status: 400 };
  return { saved: days.length };
}

export interface ExtendCycleResult extends CopyWeekResult { week?: string; weeks?: number }

/**
 * 延長一週：總週數 +1，並把最後一週的課表複製到新的一週，跳過去可直接改。
 * week 是教練正在看的最後一週起始日；本週沒課表也照樣延長（新週是空的，可從頭排）。
 */
export function extendCycle(
  db: Database, coachId: string, studentId: string, cycleId: string, week: string,
): ExtendCycleResult {
  if (!db.students.some((s) => s.id === studentId && s.coachId === coachId)) {
    return { error: "找不到學員", status: 404 };
  }
  const cycle = db.cycles.find((c) => c.id === cycleId && c.studentId === studentId);
  if (!cycle) return { error: "找不到週期", status: 404 };
  if (cycle.weeks >= MAX_CYCLE_WEEKS) {
    return { error: `週期已達上限 ${MAX_CYCLE_WEEKS} 週，請開新週期`, status: 400 };
  }
  const lastWeek = addDays(cycle.startWeek, (cycle.weeks - 1) * 7);
  if (weekStart(week) !== lastWeek) return { error: "只有在週期最後一週才能延長", status: 400 };

  const target = addDays(lastWeek, 7);
  const overlap = db.cycles.some(
    (c) => c.id !== cycle.id && c.studentId === studentId && target >= c.startWeek && target <= cycleEnd(c),
  );
  if (overlap) return { error: "下一週已經是另一個週期，請直接開新週期或切到那個週期排課", status: 409 };

  const hasSource = db.days.some((d) => d.studentId === studentId && inWeek(d.date, lastWeek));
  let saved = 0;
  if (hasSource) {
    const copied = copyWeekForward(db, studentId, target, cycle.weeks + 1);
    if (copied.error) return copied;
    saved = copied.saved ?? 0;
  } else if (db.days.some((d) => d.studentId === studentId && inWeek(d.date, target))) {
    return { error: "這一週已經有課表，不會覆蓋", status: 409 };
  }
  cycle.weeks += 1;
  return { saved, week: target, weeks: cycle.weeks };
}
