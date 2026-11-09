import { hashSync } from "bcryptjs";
import { DEV_SEED_ACCOUNTS } from "@/lib/dev-seed-accounts";
import type { Database, Student } from "@/lib/domain";
import { ensureStudentSheetLinks } from "@/lib/student-sheets";

const COACH_ID = "coach-king";
// 舊匯入資料（seed-zhongzhe / seed-guanlin）保留在磁碟上供日後重新匯入，但預設不再載入。
const STUDENT_IDS = ["stu-zhongzhe", "stu-guanlin"];
const USER_IDS = ["user-student", "user-guanlin"];

export function createSeed(_now = new Date()): Database {
  const students = DEV_SEED_ACCOUNTS.filter((a) => a.role === "student");
  const coach = DEV_SEED_ACCOUNTS.find((a) => a.role === "coach")!;
  const studentRows: Student[] = students.map((a, i) => ({
    id: STUDENT_IDS[i] ?? `stu-demo-${i + 1}`,
    name: a.name,
    coachId: COACH_ID,
    trainingAgeMonths: 0,
    bodyweightKgBaseline: 0,
    progressionRule: "B",
    active: true,
  }));
  const db: Database = {
    users: [
      ...students.map((a, i) => ({
        id: USER_IDS[i] ?? `user-demo-${i + 1}`,
        email: a.email,
        password: hashSync(a.password, 10),
        role: "student" as const,
        name: a.name,
        studentId: studentRows[i].id,
        coachId: null,
      })),
      {
        id: "user-coach",
        email: coach.email,
        password: hashSync(coach.password, 10),
        role: "coach",
        name: coach.name,
        studentId: null,
        coachId: COACH_ID,
      },
    ],
    students: studentRows,
    coaches: [{ id: COACH_ID, name: coach.name }],
    days: [],
    prescriptions: [],
    setLogs: [],
    readiness: [],
    baselines: [],
    competitions: [],
    decisions: [],
    notifications: [],
  };
  // 只補示範學員缺漏的試算表網址。正式 Blob 已有連結時不會被覆蓋。
  return ensureStudentSheetLinks(db);
}
