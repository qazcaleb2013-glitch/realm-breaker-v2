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
    weightClass: "",
    squat: emptyLift(),
    bench: emptyLift(),
    deadlift: emptyLift(),
    savedAt: null,
    completedAt: null,
  };
}

/** 補上舊資料缺的欄位，避免讀到一半的 profile。 */
export function normalizeProfile(saved?: StudentProfile): StudentProfile {
  const base = emptyProfile();
  if (!saved) return base;
  return {
    ...base,
    ...saved,
    squat: { ...base.squat, ...saved.squat },
    bench: { ...base.bench, ...saved.bench },
    deadlift: { ...base.deadlift, ...saved.deadlift },
    workType: saved.workType ?? "",
    trainingHistory: saved.trainingHistory ?? "",
    injuryHistory: saved.injuryHistory ?? "",
    weightClass: saved.weightClass ?? "",
    completedAt: saved.completedAt ?? null,
  };
}

/** 有存檔用存檔；否則以既有資料（體重基準、訓練月數、初始成績）預填。 */
export function profileFor(db: Database, studentId: string): StudentProfile {
  const student = db.students.find((s) => s.id === studentId);
  const saved = student?.profile;
  if (saved) return normalizeProfile(saved);
  const base = emptyProfile();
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

/**
 * 今日課表要不要自動跳出基本資料。
 * 只在「還沒看過這張表」且必填未齊、也還沒完成過時出現一次。
 * seenAt（profileOnboardingSeenAt）一旦寫入，缺欄位也不再自動跳。
 */
export function needsOnboarding(profile: StudentProfile, seenAt?: string | null): boolean {
  if (seenAt) return false;
  const normalized = normalizeProfile(profile);
  if (normalized.completedAt) return false;
  return missingFields(normalized).length > 0;
}

/**
 * 這次要不要顯示填寫表。要顯示的話回傳應寫入的 seenAt（既有的不覆寫）。
 * 呼叫端只在 showNow 時把 seenAt 存進學員，讓重新整理與下次登入不再跳。
 */
export function openProfileGate(
  seenAt: string | null | undefined,
  profile: StudentProfile,
  now = new Date(),
): { seenAt: string | null; showNow: boolean } {
  const showNow = needsOnboarding(profile, seenAt);
  if (!showNow) return { seenAt: seenAt ?? null, showNow: false };
  return { seenAt: seenAt || now.toISOString(), showNow: true };
}

/** 寫入儲存時間；必填齊全（或先前已經完成過）才蓋上 completedAt，且完成後不撤銷。 */
export function applyProfileSave(
  next: StudentProfile,
  prev: StudentProfile | undefined,
  now = new Date(),
): StudentProfile {
  const savedAt = now.toISOString();
  const previous = prev ? normalizeProfile(prev) : undefined;
  const saved = normalizeProfile(next);
  const prevDone = Boolean(previous?.completedAt) || (previous ? missingFields(previous).length === 0 : false);
  const nextDone = missingFields(saved).length === 0;
  const completedAt = nextDone || prevDone ? previous?.completedAt || savedAt : null;
  return { ...saved, savedAt, completedAt };
}

/** 有沒有任何訓練資料（課表或紀錄）。基本資料是否強制填寫不再看這個。 */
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
  p.weightClass = text(body.weightClass, "量級").slice(0, 20);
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
