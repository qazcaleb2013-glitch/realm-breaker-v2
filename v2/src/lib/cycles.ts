import { addDays, weekStart } from "@/lib/dates";
import type { Cycle } from "@/lib/types";
import { DEFAULT_PROGRESSION, type Progression } from "@/lib/progression";

export const MAX_CYCLE_WEEKS = 26;

export function cycleEnd(c: Cycle): string {
  return addDays(c.startWeek, c.weeks * 7 - 1);
}

/**
 * 某天落在哪個週期的第幾週。週期重疊時以較晚開始的為準。
 * 沒有週期時回傳 null。
 */
export function cycleWeekOf(cycles: Cycle[], studentId: string, date: string): { cycle: Cycle; weekNo: number } | null {
  const hits = cycles
    .filter((c) => c.studentId === studentId && date >= c.startWeek && date <= cycleEnd(c))
    .sort((a, b) => b.startWeek.localeCompare(a.startWeek));
  const cycle = hits[0];
  if (!cycle) return null;
  const days = (Date.parse(`${weekStart(date)}T00:00:00Z`) - Date.parse(`${cycle.startWeek}T00:00:00Z`)) / 86400000;
  return { cycle, weekNo: Math.floor(days / 7) + 1 };
}

/** 驗證週期輸入。開始日會對齊到週一。 */
function parseProgression(raw: unknown): { value?: Progression; error?: string } {
  if (raw === undefined || raw === null) return { value: DEFAULT_PROGRESSION };
  const o = raw as Record<string, unknown>;
  const step = (o.stepKg ?? {}) as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  for (const k of ["squat", "bench", "deadlift"] as const) {
    if (!num(step[k], 0, 20)) return { error: "每週加重需在 0–20 kg" };
  }
  if (!num(o.deloadEvery, 0, 12) || !Number.isInteger(o.deloadEvery)) return { error: "減載間隔需是 0–12 週" };
  if (!num(o.deloadPct, 50, 100)) return { error: "減載比例需在 50–100%" };
  if (!num(o.accessoryExtraSetFromWeek, 0, MAX_CYCLE_WEEKS) || !Number.isInteger(o.accessoryExtraSetFromWeek)) return { error: "輔助加組週需是 0–26" };
  return {
    value: {
      stepKg: { squat: step.squat as number, bench: step.bench as number, deadlift: step.deadlift as number },
      deloadEvery: o.deloadEvery as number,
      deloadPct: o.deloadPct as number,
      accessoryExtraSetFromWeek: o.accessoryExtraSetFromWeek as number,
    },
  };
}

export function parseCycle(body: Record<string, unknown>): { value?: { name: string; startWeek: string; weeks: number; progression: Progression }; error?: string } {
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (!name) return { error: "請輸入週期名稱" };
  const start = body.startWeek;
  if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) {
    return { error: "開始日期格式錯誤" };
  }
  const weeks = body.weeks;
  if (typeof weeks !== "number" || !Number.isInteger(weeks) || weeks < 1 || weeks > MAX_CYCLE_WEEKS) {
    return { error: `週期長度需是 1–${MAX_CYCLE_WEEKS} 週` };
  }
  const prog = parseProgression(body.progression);
  if (prog.error) return { error: prog.error };
  return { value: { name, startWeek: weekStart(start), weeks, progression: prog.value as Progression } };
}
