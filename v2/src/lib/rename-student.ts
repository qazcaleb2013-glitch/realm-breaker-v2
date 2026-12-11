import type { Database } from "./types";

/** 改學員名字：只能改自己的學員。學員資料、登入帳號的顯示名稱、學員自己留言的署名一起改。 */
export function renameStudent(db: Database, coachId: string, studentId: string, name: string): boolean {
  const s = db.students.find((x) => x.id === studentId && x.coachId === coachId);
  if (!s) return false;
  s.name = name;
  for (const u of db.users) if (u.role === "student" && u.profileId === studentId) u.name = name;
  for (const t of db.threads ?? []) if (t.studentId === studentId && t.authorRole === "student") t.authorName = name;
  return true;
}
