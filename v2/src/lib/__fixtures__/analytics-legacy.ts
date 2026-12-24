// 優化前的 weeklyProgress 原樣保留，只給測試比對輸出用。不要在正式程式裡引用。
import { weekStart } from "@/lib/dates";
import { weekLabelOf } from "@/lib/program";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { studentE1rm } from "@/lib/rpe-table";
import { liftOf, type WeekPoint } from "@/lib/analytics";
import type { Database } from "@/lib/types";

export function legacyWeeklyProgress(db: Database, studentId: string): WeekPoint[] {
  const weeks = new Map<string, WeekPoint>();
  const lib = libraryFor(db, studentId);
  const est1rm = studentE1rm(db, studentId);
  for (const set of db.sets) {
    if (set.studentId !== studentId || !set.isWorking) continue;
    const rx = db.prescriptions.find((p) => p.id === set.prescriptionId);
    const day = rx && db.days.find((d) => d.id === rx.dayId);
    if (!rx || !day) continue;
    const key = weekStart(day.date);
    const point = weeks.get(key) ?? { week: key, label: weekLabelOf(db, studentId, key) ?? "", squat: null, bench: null, deadlift: null, tonnageKg: 0, workingSets: 0 };
    point.tonnageKg += set.loadKg * set.reps;
    point.workingSets += 1;
    // 變化式（高槓、SSB、窄推…）依動作庫比例折回比賽動作；不在庫裡的本體動作直接算；替代動作不算
    const conv = set.substitute ? null : toCompetitionKg(lib, rx.exercise, set.loadKg);
    const lift = set.substitute ? null : conv?.lift ?? liftOf(rx.exercise);
    // 三大項用這位學員的個人 RPE 表估（跟建議重量、今日 1RM 同一套）
    const est = lift ? est1rm.byLift(lift, conv ? conv.kg : set.loadKg, set.reps, set.rpe) : null;
    if (lift && est !== null && (point[lift] === null || est > (point[lift] as number))) point[lift] = est;
    weeks.set(key, point);
  }
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
}
