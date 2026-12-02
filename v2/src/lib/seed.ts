import bcrypt from "bcryptjs";
import { addDays, todayTaipei, weekStart } from "@/lib/dates";
import type { Database, Day, Prescription } from "@/lib/types";

/**
 * 第一次啟動才建立。開發環境有示範帳號；正式環境只建立環境變數指定的教練，
 * 不會有任何寫死的帳密。
 */
export function createSeed(): Database {
  const prod = process.env.NODE_ENV === "production";
  const coachEmail = process.env.COACH_EMAIL ?? (prod ? "" : "coach@example.com");
  const coachPassword = process.env.COACH_PASSWORD ?? (prod ? "" : "coach1234");

  const db: Database = {
    users: [], coaches: [], students: [], days: [], prescriptions: [],
    sets: [], adjustments: [], readiness: [], threads: [],
  };
  if (!coachEmail || !coachPassword) return db;

  db.coaches.push({ id: "coach-1", name: "教練" });
  db.users.push({
    id: "user-coach-1", email: coachEmail.toLowerCase(),
    passwordHash: bcrypt.hashSync(coachPassword, 10),
    name: "教練", role: "coach", profileId: "coach-1",
  });
  if (prod) return db;

  db.students.push({ id: "stu-1", coachId: "coach-1", name: "示範學員", active: true, coachNote: "這週重點：深蹲底部穩定，頂組控制在 RPE 8。" });
  db.users.push({
    id: "user-stu-1", email: "student@example.com",
    passwordHash: bcrypt.hashSync("student1234", 10),
    name: "示範學員", role: "student", profileId: "stu-1",
  });

  const monday = weekStart(todayTaipei());
  const plan: { offset: number; title: string; d2: boolean; items: [string, boolean, number, number, number, number, number][] }[] = [
    { offset: 0, title: "下肢 容量", d2: false, items: [
      ["背蹲", true, 4, 5, 7.5, 100, 110], ["羅馬尼亞硬舉", false, 3, 8, 7, 80, 90], ["腿推", false, 3, 10, 8, 140, 160] ] },
    { offset: 2, title: "上肢 技術", d2: true, items: [
      ["槓鈴臥推", true, 5, 3, 7.5, 80, 87.5], ["引體向上", false, 4, 6, 8, 0, 10] ] },
    { offset: 4, title: "硬舉 強度", d2: false, items: [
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
