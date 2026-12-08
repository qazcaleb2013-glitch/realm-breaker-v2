import { addDays } from "@/lib/dates";
import type { Database, StudentProfile } from "@/lib/types";

export type ProfileInput = Omit<StudentProfile, "updatedAt">;

export function parseProfile(body: Record<string, unknown>, today: string): { value?: ProfileInput; errors: string[] } {
  const errors: string[] = [];
  const num = (k: string, min: number, max: number, label: string, step = 0.1): number | null => {
    const raw = body[k];
    if (raw === null || raw === undefined || raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) { errors.push(`${label}需在 ${min}–${max}`); return null; }
    return Math.round(n / step) * step;
  };
  let birthDate: string | null = null;
  if (body.birthDate) {
    const b = String(body.birthDate);
    const age = /^\d{4}-\d{2}-\d{2}$/.test(b) ? ageOn(b, today) : null;
    if (age === null || age < 8 || age > 90) errors.push("生日格式錯誤或年齡不合理");
    else birthDate = b;
  }
  const heightCm = num("heightCm", 100, 230, "身高 ", 0.5);
  const bodyweightKg = num("bodyweightKg", 25, 300, "體重 ");
  const thisYear = Number(today.slice(0, 4));
  const trainingSinceYear = num("trainingSinceYear", 1960, thisYear, "開始訓練年份 ", 1);
  if (errors.length) return { errors };
  return { value: { birthDate, heightCm, bodyweightKg: bodyweightKg === null ? null : Math.round(bodyweightKg * 10) / 10, trainingSinceYear }, errors };
}

export function ageOn(birthDate: string, today: string): number | null {
  const [y, m, d] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!y || !m || !d) return null;
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

export interface ProfileSummary {
  age: number | null;
  heightCm: number | null;
  /** 近 30 天每日體重的平均；沒有就用基本資料填的體重 */
  bodyweightKg: number | null;
  bodyweightSource: "log" | "profile" | null;
  bmi: number | null;
  trainingYears: number | null;
  missing: string[];
}

export function profileSummary(db: Database, studentId: string, today: string): ProfileSummary {
  const p = db.students.find((s) => s.id === studentId)?.profile;
  const from = addDays(today, -29);
  const logs = db.readiness.filter((r) => r.studentId === studentId && r.date >= from && r.date <= today && r.bodyweightKg).map((r) => r.bodyweightKg as number);
  const bw = logs.length ? Math.round((logs.reduce((a, x) => a + x, 0) / logs.length) * 10) / 10 : p?.bodyweightKg ?? null;
  const h = p?.heightCm ?? null;
  const missing = [!p?.birthDate && "生日", !h && "身高", bw === null && "體重"].filter(Boolean) as string[];
  return {
    age: p?.birthDate ? ageOn(p.birthDate, today) : null,
    heightCm: h,
    bodyweightKg: bw,
    bodyweightSource: logs.length ? "log" : p?.bodyweightKg ? "profile" : null,
    bmi: bw && h ? Math.round((bw / (h / 100) ** 2) * 10) / 10 : null,
    trainingYears: p?.trainingSinceYear ? Number(today.slice(0, 4)) - p.trainingSinceYear : null,
    missing,
  };
}
