import type { Database, LiftStandard, MainLift, StudentProfile } from "@/lib/domain";

export const LIFTS: { key: MainLift; label: string }[] = [
  { key: "squat", label: "深蹲" },
  { key: "bench", label: "臥推" },
  { key: "deadlift", label: "硬拉" },
];

const emptyLift = (): LiftStandard => ({ prKg: null, set3Kg: null, set5Kg: null });

export function emptyProfile(): StudentProfile {
  return {
    heightCm: null,
    bodyweightKg: null,
    trainingYears: null,
    workType: "",
    trainingHistory: "",
    injuryHistory: "",
    squat: emptyLift(),
    bench: emptyLift(),
    deadlift: emptyLift(),
    savedAt: null,
  };
}

/** 有存檔用存檔；否則以既有資料（體重基準、訓練月數、初始成績）預填。 */
export function profileFor(db: Database, studentId: string): StudentProfile {
  const student = db.students.find((s) => s.id === studentId);
  const base = emptyProfile();
  const saved = student?.profile;
  if (saved) {
    return {
      ...base,
      ...saved,
      squat: { ...base.squat, ...saved.squat },
      bench: { ...base.bench, ...saved.bench },
      deadlift: { ...base.deadlift, ...saved.deadlift },
    };
  }
  if (!student) return base;
  if (student.bodyweightKgBaseline > 0) base.bodyweightKg = student.bodyweightKgBaseline;
  if (student.trainingAgeMonths > 0) {
    base.trainingYears = Math.round((student.trainingAgeMonths / 12) * 10) / 10;
  }
  for (const { key } of LIFTS) {
    const latest = (db.baselines ?? [])
      .filter((b) => b.studentId === studentId && b.lift === key)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) base[key].prKg = latest.kg;
  }
  return base;
}

export function missingFields(p: StudentProfile): string[] {
  const out: string[] = [];
  if (p.heightCm == null) out.push("身高");
  if (p.trainingYears == null) out.push("訓練年限");
  if (!p.workType.trim()) out.push("工作類型");
  if (!p.trainingHistory.trim()) out.push("訓練史");
  if (!p.injuryHistory.trim()) out.push("傷病史");
  for (const { key, label } of LIFTS) {
    const l = p[key];
    if (l.prKg == null || l.set3Kg == null || l.set5Kg == null) out.push(`${label}數據`);
  }
  return out;
}

/** 有沒有任何訓練資料（課表或紀錄）——全新空白學員必須先存一次，不可「稍後」。 */
export function hasHistory(db: Database, studentId: string) {
  return (
    db.setLogs.some((s) => s.studentId === studentId) ||
    (db.baselines ?? []).some((b) => b.studentId === studentId)
  );
}

function num(v: unknown, min: number, max: number, label: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label}請填 ${min}–${max}`);
  return Math.round(n * 10) / 10;
}

function text(v: unknown, label: string) {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length > 1000) throw new Error(`${label}請少於 1000 字`);
  return s;
}

export function parseProfile(body: Record<string, unknown>): StudentProfile {
  const p = emptyProfile();
  p.heightCm = num(body.heightCm, 100, 250, "身高");
  p.bodyweightKg = num(body.bodyweightKg, 30, 250, "體重");
  p.trainingYears = num(body.trainingYears, 0, 60, "訓練年限");
  p.workType = text(body.workType, "工作類型").slice(0, 100);
  p.trainingHistory = text(body.trainingHistory, "訓練史");
  p.injuryHistory = text(body.injuryHistory, "傷病史");
  for (const { key, label } of LIFTS) {
    const raw = (body[key] ?? {}) as Record<string, unknown>;
    p[key] = {
      prKg: num(raw.prKg, 0, 500, `${label} PR`),
      set3Kg: num(raw.set3Kg, 0, 500, `${label} 3次組`),
      set5Kg: num(raw.set5Kg, 0, 500, `${label} 5次組`),
    };
  }
  return p;
}
