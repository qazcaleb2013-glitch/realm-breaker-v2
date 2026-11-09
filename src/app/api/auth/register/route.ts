import { randomUUID } from "node:crypto";
import { publicUser, setSessionCookie } from "@/lib/auth";
import type { User } from "@/lib/domain";
import { hashPassword } from "@/lib/password";
import { checkInviteCode, isEmailAllowed } from "@/lib/registration";
import { fail, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

const COACH_ID = "coach-king";
const COACH_NAME = "King";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = await readJson(request);
  const requestedRole = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "";
  if (requestedRole && requestedRole !== "student") {
    return fail("教練帳號不能自行註冊", 403);
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!email || !password || !name) return fail("請填寫姓名、Email 和密碼");
  if (!EMAIL_RE.test(email)) return fail("Email 格式不正確");
  if (password.length < 8) return fail("密碼至少需 8 個字元");
  if (name.length > 50) return fail("姓名過長");

  const invite = checkInviteCode(body?.inviteCode);
  if (invite === "closed") return fail("目前未開放註冊", 403);
  if (invite === "invalid") return fail("邀請碼無效", 403);

  const hashed = hashPassword(password);
  const user = await updateDb((db): User | "denied" | null => {
    if (!isEmailAllowed(email, db.allowedEmails)) return "denied";
    if (db.users.some((u) => u.email === email)) return null;
    if (!db.coaches.some((c) => c.id === COACH_ID)) {
      db.coaches.push({ id: COACH_ID, name: COACH_NAME });
    }
    const studentId = `stu-${randomUUID()}`;
    db.students.push({
      id: studentId,
      name,
      coachId: COACH_ID,
      trainingAgeMonths: 0,
      bodyweightKgBaseline: 0,
      progressionRule: "B",
      active: true,
    });
    const created: User = {
      id: `user-${randomUUID()}`,
      email,
      password: hashed,
      role: "student",
      name,
      studentId,
      coachId: null,
    };
    db.users.push(created);
    return created;
  });
  if (user === "denied") return fail("此 Email 未獲註冊許可", 403);
  if (!user) return fail("此 Email 已註冊", 409);
  await setSessionCookie(user.id);
  return Response.json({ user: publicUser(user) });
}
