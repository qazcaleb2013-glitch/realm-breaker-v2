import type { Database, MainLift, Student } from "@/lib/domain";
import { chartTable, fitChart, type ChartFit } from "@/lib/rpe-chart";
import { liftFamilyOf } from "@/lib/progress/analytics";
import {
  RPE_LIFTS,
  buildCalibration,
  resolveRpeProfile,
  type CalibrationSample,
  type LiftCalibration,
  type LiftRpeProfile,
} from "@/lib/rpe-profile";

/** 動作名稱 → 用哪一份量表。變化式（暫停蹲、窄推…）跟著本體；其他動作沒有個人量表。 */
export function rpeLiftOf(exercise: string): MainLift | null {
  const family = liftFamilyOf(exercise);
  return family === "other" ? null : family;
}

export function rpeProfileFor(student: Pick<Student, "rpeProfiles"> | undefined, exercise: string): LiftRpeProfile | null {
  const lift = rpeLiftOf(exercise);
  return lift ? resolveRpeProfile(student?.rpeProfiles, lift) : null;
}

/** 這位學員某一項所有做過頂組確認的組（含變化式），由舊到新。 */
export function calibrationSamples(db: Database, studentId: string, lift: MainLift, limit = 40): CalibrationSample[] {
  const prescriptions = new Map(db.prescriptions.filter((item) => item.studentId === studentId).map((item) => [item.id, item]));
  const days = new Map(db.days.map((day) => [day.id, day.date]));
  const samples: CalibrationSample[] = [];
  for (const set of db.setLogs) {
    if (set.studentId !== studentId || !set.topCheck || !(set.rpe > 0)) continue;
    const prescription = prescriptions.get(set.prescriptionId);
    if (!prescription) continue;
    const setLift = set.topCheck.lift ?? rpeLiftOf(prescription.exercise);
    if (setLift !== lift) continue;
    samples.push({
      date: days.get(prescription.dayId) ?? set.completedAt.slice(0, 10),
      feel: set.rpe,
      speed: set.topCheck.speed,
      rir: set.topCheck.rir,
      velocityMs: set.topCheck.velocityMs ?? null,
    });
  }
  samples.sort((a, b) => a.date.localeCompare(b.date));
  return samples.slice(-limit);
}

/** 百分比量表要有可靠的 1RM 當錨點：最新的測試／比賽成績優先，其次學員自填 PR。 */
export function anchorFor(db: Database, student: Student, lift: MainLift): { kg: number; source: string } | null {
  const tested = (db.baselines ?? [])
    .filter((item) => item.studentId === student.id && item.lift === lift && item.kg > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (tested) return { kg: tested.kg, source: `${tested.date} ${tested.source}` };
  const pr = student.profile?.[lift === "squat" ? "squat" : lift === "bench" ? "bench" : "deadlift"]?.prKg;
  return pr && pr > 0 ? { kg: pr, source: "學員自填 PR" } : null;
}

export interface StudentRpeSystem {
  studentId: string;
  lifts: {
    profile: LiftRpeProfile;
    calibration: LiftCalibration;
    recent: CalibrationSample[];
    /** 次數 × RPE → %1RM（含個人修正）；有錨點時 kg 才有值 */
    chart: ReturnType<typeof chartTable>;
    anchor: { kg: number; source: string } | null;
    chartFit: ChartFit;
  }[];
}

export function buildStudentRpeSystem(db: Database, studentId: string): StudentRpeSystem {
  const student = db.students.find((item) => item.id === studentId);
  if (!student) throw new Error("找不到學員");
  const prescriptions = new Map(db.prescriptions.filter((item) => item.studentId === studentId).map((item) => [item.id, item]));
  return {
    studentId,
    lifts: RPE_LIFTS.map((lift) => {
      const profile = resolveRpeProfile(student.rpeProfiles, lift);
      const samples = calibrationSamples(db, studentId, lift);
      const calibration = buildCalibration(profile, samples);
      const anchor = anchorFor(db, student, lift);
      const workSets = db.setLogs.filter((set) => {
        if (set.studentId !== studentId || !set.isWorkingSet) return false;
        const prescription = prescriptions.get(set.prescriptionId);
        return prescription != null && rpeLiftOf(prescription.exercise) === lift && prescription.isMainLift;
      });
      const chartFit = anchor ? fitChart(lift, anchor.kg, workSets) : { n: 0, medianGapPts: null };
      if (anchor && chartFit.medianGapPts != null && chartFit.n >= 6) {
        const suggested = Math.max(-10, Math.min(10, Math.round((chartFit.medianGapPts + profile.chartOffset) * 2) / 2));
        if (Math.abs(suggested - profile.chartOffset) >= 1) {
          calibration.suggestions.push({
            field: "chartOffset",
            current: profile.chartOffset,
            suggested,
            samples: chartFit.n,
            reason: `${chartFit.n} 組正式組平均比表上 ${chartFit.medianGapPts > 0 ? "高" : "低"} ${Math.abs(chartFit.medianGapPts)} 個百分點（以 ${anchor.kg} kg 為 1RM）`,
          });
        }
      }
      return { profile, calibration, recent: samples.slice(-8).reverse(), chart: chartTable(lift, profile.chartOffset), anchor, chartFit };
    }),
  };
}
