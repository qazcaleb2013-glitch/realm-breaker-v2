import { liftOf } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { rpeIsPicked, setDateResolver, targetRpeResolver } from "@/lib/rpe-target";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export interface RpeAccuracy { lift: "squat" | "bench" | "deadlift"; planned: number; reported: number; diff: number; sets: number }

const MIN_SETS = 4;

/** 近 4 週主項（RPE 制）正式組：課表目標 RPE 的平均 vs 學員回報的平均。只當參考。 */
export function rpeAccuracy(db: Database, studentId: string, today: string): RpeAccuracy[] {
  const since = addDays(today, -28);
  const lib = libraryFor(db, studentId);
  const acc = new Map<RpeAccuracy["lift"], { p: number; r: number; n: number }>();
  const targetOf = targetRpeResolver(db);
  const dateOf = setDateResolver(db);
  const rxById = byId(db.prescriptions);
  for (const s of db.sets) {
    if (s.studentId !== studentId || !s.isWorking || s.substitute || !rpeIsPicked(s) || !(s.rpe > 0) || dateOf(s) < since) continue;
    const rx = rxById.get(s.prescriptionId);
    if (!rx || !rx.isMain || (rx.effort ?? "rpe") !== "rpe") continue;
    const target = targetOf(rx, s);
    if (!(target > 0)) continue;
    const lift = toCompetitionKg(lib, rx.exercise, 1)?.lift ?? liftOf(rx.exercise);
    if (!lift) continue;
    const a = acc.get(lift) ?? { p: 0, r: 0, n: 0 };
    a.p += target; a.r += s.rpe; a.n += 1;
    acc.set(lift, a);
  }
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return (["squat", "bench", "deadlift"] as const).flatMap((lift) => {
    const a = acc.get(lift);
    if (!a || a.n < MIN_SETS) return [];
    const planned = r1(a.p / a.n), reported = r1(a.r / a.n);
    return [{ lift, planned, reported, diff: r1(reported - planned), sets: a.n }];
  });
}

export function rpeVerdict(diff: number): { text: string; tone: "ok" | "low" | "high" } {
  if (diff <= -0.75) return { text: "常低報 → 重量可能還能加", tone: "low" };
  if (diff >= 0.75) return { text: "常高報 → 疲勞偏高或重量偏重", tone: "high" };
  return { text: "準確", tone: "ok" };
}
