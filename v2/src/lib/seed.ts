import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import type { PlanDayInput } from "@/lib/plan";
import type { Database, Day, Prescription } from "@/lib/types";

/**
 * 空白資料庫。開發環境再加上示範課表。
 * 教練與學員帳號由 ensureAccounts 依環境變數建立，正式環境不會有寫死的帳密。
 */
export function createSeed(): Database {
  const db: Database = {
    users: [], coaches: [], students: [], days: [], prescriptions: [],
    sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
  };
  if (process.env.NODE_ENV === "production") return db;

  db.coaches.push({ id: "coach-1", name: "教練" });
  db.students.push({ id: "stu-1", coachId: "coach-1", name: "示範學員", active: true, coachNote: "這週重點：深蹲底部穩定，頂組控制在 RPE 8。" });

  const monday = weekStart(todayTaipei());
  const plan: { offset: number; title: string; d2: boolean; items: [string, boolean, number, number, number, number, number][] }[] = [
    { offset: 0, title: "下肢 容量", d2: false, items: [
      ["低槓深蹲", true, 4, 5, 7.5, 100, 110], ["RDL", false, 3, 8, 7, 80, 90], ["腿推", false, 3, 10, 8, 140, 160] ] },
    { offset: 1, title: "上肢 技術", d2: true, items: [
      ["槓鈴臥推", true, 5, 3, 7.5, 80, 87.5], ["引體向上", false, 4, 6, 8, 0, 10] ] },
    { offset: 2, title: "硬舉 強度", d2: false, items: [
      ["硬舉", true, 4, 3, 8, 140, 150], ["前蹲", false, 3, 5, 7.5, 80, 90] ] },
  ];
  plan.forEach((p, i) => {
    const day: Day = { id: `day-seed-${i}`, studentId: "stu-1", date: addDays(monday, p.offset), title: p.title, weekNo: 1, isD2: p.d2 };
    db.days.push(day);
    p.items.forEach(([exercise, isMain, sets, reps, rpe, min, max], order) => {
      const rx: Prescription = {
        id: `rx-seed-${i}-${order}`, dayId: day.id, studentId: "stu-1", order,
        exercise, isMain, sets, reps, targetRpe: rpe, loadMinKg: min, loadMaxKg: max,
        plannedKg: Math.round(((min + max) / 2) / 1.25) * 1.25,
        volumeMode: isMain ? "anchored" : "capacity", maxExtraSets: isMain ? 0 : 1, note: "",
      };
      db.prescriptions.push(rx);
    });
  });
  return db;
}

/**
 * 由 email 決定的穩定 ID。Vercel 每個實例的資料庫各自獨立，
 * 隨機 ID 會讓登入 cookie 在另一個實例找不到使用者，於是一直被導回登入頁。
 */
export function stableId(prefix: string, email: string): string {
  return `${prefix}-${createHash("sha256").update(email).digest("hex").slice(0, 12)}`;
}

/**
 * 依環境變數補上教練與學員帳號（只建立缺少的，不改既有帳號的密碼）。
 *   COACH_EMAIL / COACH_PASSWORD
 *   STUDENT_EMAIL / STUDENT_PASSWORD / STUDENT_NAME（選填）
 * 回傳是否有改動。已存在的資料也會補上，所以設定好環境變數後不用清資料。
 */
export function ensureAccounts(db: Database, opts: { syncPasswords?: boolean } = {}): boolean {
  const prod = process.env.NODE_ENV === "production";
  const coachEmail = (process.env.COACH_EMAIL ?? (prod ? "" : "coach@example.com")).trim().toLowerCase();
  const coachPassword = process.env.COACH_PASSWORD ?? (prod ? "" : "coach1234");
  const studentEmail = (process.env.STUDENT_EMAIL ?? (prod ? "" : "student@example.com")).trim().toLowerCase();
  const studentPassword = process.env.STUDENT_PASSWORD ?? (prod ? "" : "student1234");
  const studentName = process.env.STUDENT_NAME?.trim() || "學員";

  let changed = false;

  // 既有帳號：若環境變數的密碼已改，同步成新密碼（只在每個實例啟動時做一次）
  const sync = (email: string, password: string) => {
    const user = db.users.find((u) => u.email === email);
    if (!user || !opts.syncPasswords || !password) return;
    if (user.role === "student" && user.passwordEnc) return; // 學員自己改過密碼，不要被環境變數蓋回去
    if (!bcrypt.compareSync(password, user.passwordHash)) {
      user.passwordHash = bcrypt.hashSync(password, 10);
      changed = true;
    }
  };
  sync(coachEmail, coachPassword);
  sync(studentEmail, studentPassword);

  if (coachEmail && coachPassword && !db.users.some((u) => u.email === coachEmail)) {
    let coach = db.coaches[0];
    if (!coach) {
      coach = { id: stableId("coach", coachEmail), name: "教練" };
      db.coaches.push(coach);
    }
    db.users.push({
      id: stableId("user", coachEmail), email: coachEmail,
      passwordHash: bcrypt.hashSync(coachPassword, 10),
      name: "教練", role: "coach", profileId: coach.id,
    });
    changed = true;
  }

  if (studentEmail && studentPassword && !db.users.some((u) => u.email === studentEmail)) {
    const coach = db.coaches[0];
    if (coach) {
      let student = db.students.find((s) => s.coachId === coach.id);
      if (!student) {
        student = { id: stableId("stu", studentEmail), coachId: coach.id, name: studentName, active: true, coachNote: "" };
        db.students.push(student);
      }
      db.users.push({
        id: stableId("user", studentEmail), email: studentEmail,
        passwordHash: bcrypt.hashSync(studentPassword, 10),
        name: student.name, role: "student", profileId: student.id,
      });
      changed = true;
    }
  }
  return changed;
}

/** 示範一週課表（週一、三、五），給教練一鍵放入後再自行修改。輔助項不設重量區間，只設 RPE／RIR／MRS。 */
export function sampleDays(week: string): PlanDayInput[] {
  const main = (exercise: string, sets: number, reps: number, targetRpe: number, min: number, max: number) => ({
    exercise, isMain: true, sets, reps, targetRpe, effort: "rpe" as const,
    loadMinKg: min, loadMaxKg: max, plannedKg: Math.round(((min + max) / 2) / 1.25) * 1.25,
    volumeMode: "anchored" as const, maxExtraSets: 0, note: "",
  });
  const acc = (exercise: string, sets: number, reps: number, effort: "rpe" | "rir" | "mrs", value: number) => ({
    exercise, isMain: false, sets, reps, effort,
    targetRpe: effort === "rpe" ? value : effort === "rir" ? 10 - value : 10,
    ...(effort === "rir" ? { targetRir: value } : {}),
    loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored" as const, maxExtraSets: 0, note: "",
  });
  return [
    { date: addDays(week, 0), title: "下肢 容量", isD2: false, items: [
      main("低槓深蹲", 4, 5, 7.5, 100, 110), acc("羅馬尼亞硬舉", 3, 8, "rpe", 7.5), acc("腿推", 3, 10, "rpe", 8)] },
    { date: addDays(week, 1), title: "上肢 技術", isD2: true, items: [
      main("槓鈴臥推", 5, 3, 7.5, 80, 87.5), acc("引體向上", 4, 6, "rpe", 8)] },
    { date: addDays(week, 2), title: "硬舉 強度", isD2: false, items: [
      main("傳統硬舉", 4, 3, 8, 140, 150), acc("前蹲", 3, 5, "rpe", 7.5)] },
  ];
}
