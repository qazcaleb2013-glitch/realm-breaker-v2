import { randomUUID } from "node:crypto";
import { requireCoach } from "@/lib/auth";
import type { User } from "@/lib/domain";
import { sheetsConfigured, spreadsheetIdFrom } from "@/lib/google-sheets";
import { hashPassword } from "@/lib/password";
import { fail, messageOf, readJson } from "@/lib/request";
import { syncStudentFromSheet } from "@/lib/sheet-sync";
import { updateDb, viewDb } from "@/lib/store";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 教練的學生清單（含試算表連結狀態）。 */
export async function GET() {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const students = await viewDb((db) =>
    db.students
      .filter((s) => s.coachId === coachId)
      .map((s) => ({
        id: s.id,
        name: s.name,
        email: db.users.find((u) => u.studentId === s.id)?.email ?? null,
        sheet: s.sheet ?? null,
        coachNote: s.coachNote ?? null,
        today: db.days.find((d) => d.studentId === s.id)?.blockName ?? null,
      })),
  );
  return Response.json({ students, sheetsConfigured: sheetsConfigured() });
}

/** 教練建立學生帳號，並（選填）連結試算表後立刻同步一次。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const sheetUrl = typeof body?.sheetUrl === "string" ? body.sheetUrl.trim() : "";
  const tab = typeof body?.tab === "string" ? body.tab.trim() : "";

  if (!name || name.length > 50) return fail("請填寫姓名");
  if (!EMAIL_RE.test(email)) return fail("Email 格式不正確");
  if (password.length < 6) return fail("臨時密碼至少 6 個字元");
  const spreadsheetId = sheetUrl ? spreadsheetIdFrom(sheetUrl) : null;
  if (sheetUrl && !spreadsheetId) return fail("試算表網址不正確");
  if (spreadsheetId && !tab) return fail("請填寫分頁名稱");

  const hashed = hashPassword(password);
  const created = await updateDb((db): { studentId: string } | null => {
    if (db.users.some((u) => u.email === email)) return null;
    const studentId = `stu-${randomUUID()}`;
    db.students.push({
      id: studentId,
      name,
      coachId,
      trainingAgeMonths: 0,
      bodyweightKgBaseline: 0,
      progressionRule: "B",
      active: true,
      sheet: spreadsheetId ? { spreadsheetId, tab, lastSyncedAt: null, lastError: null } : undefined,
    });
    const user: User = {
      id: `user-${randomUUID()}`,
      email,
      password: hashed,
      role: "student",
      name,
      studentId,
      coachId: null,
    };
    db.users.push(user);
    return { studentId };
  });
  if (!created) return fail("這個 Email 已經有帳號了", 409);

  let syncError: string | null = null;
  let todayKey: string | null = null;
  if (spreadsheetId) {
    try {
      todayKey = (await syncStudentFromSheet(created.studentId)).todayKey;
    } catch (error) {
      syncError = messageOf(error);
    }
  }
  return Response.json({ studentId: created.studentId, todayKey, syncError });
}

/** 修改學生的試算表連結。 */
export async function PATCH(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const sheetUrl = typeof body?.sheetUrl === "string" ? body.sheetUrl.trim() : "";
  const tab = typeof body?.tab === "string" ? body.tab.trim() : "";
  const spreadsheetId = spreadsheetIdFrom(sheetUrl);
  if (!spreadsheetId) return fail("試算表網址不正確");
  if (!tab) return fail("請填寫分頁名稱");
  const ok = await updateDb((db) => {
    const student = db.students.find((s) => s.id === studentId && s.coachId === coachId);
    if (!student) return false;
    student.sheet = { spreadsheetId, tab, lastSyncedAt: null, lastError: null };
    return true;
  });
  if (!ok) return fail("找不到學員", 404);
  return Response.json({ ok: true });
}
