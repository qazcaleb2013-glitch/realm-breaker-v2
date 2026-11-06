import { randomUUID } from "node:crypto";
import { requireCoach } from "@/lib/auth";
import type { User } from "@/lib/domain";
import { normalizeSheetTab, sheetsConfigured, spreadsheetIdFrom } from "@/lib/google-sheets";
import { resolveStudentSheetUrl, sheetEditUrl } from "@/lib/student-sheets";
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
        active: s.active !== false,
        email: db.users.find((u) => u.studentId === s.id)?.email ?? null,
        sheet: s.sheet ?? null,
        spreadsheetId: s.spreadsheetId ?? s.sheet?.spreadsheetId ?? null,
        sheetUrl: resolveStudentSheetUrl(s),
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
  const tab = normalizeSheetTab(typeof body?.tab === "string" ? body.tab : "");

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
      ...(spreadsheetId
        ? {
            spreadsheetId,
            sheetUrl: sheetEditUrl(spreadsheetId),
            sheet: { spreadsheetId, tab, lastSyncedAt: null, lastError: null },
          }
        : {}),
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

/** 修改學生的試算表連結（網址、分頁；姓名與 Email 有送才改）。分頁名稱會正規化全形標點。 */
export async function PATCH(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const name = typeof body?.name === "string" ? body.name.trim() : undefined;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : undefined;
  const sheetUrl = typeof body?.sheetUrl === "string" ? body.sheetUrl.trim() : "";
  const tab = normalizeSheetTab(typeof body?.tab === "string" ? body.tab : "");
  const spreadsheetId = spreadsheetIdFrom(sheetUrl);
  if (!studentId) return fail("找不到學員", 404);
  if (name !== undefined && (!name || name.length > 50)) return fail("請填寫姓名");
  if (email !== undefined && email !== "" && !EMAIL_RE.test(email)) return fail("Email 格式不正確");
  if (!spreadsheetId) return fail("試算表網址不正確");
  if (!tab) return fail("請填寫分頁名稱");

  const saved = await updateDb(
    (db): { ok: true; name: string; email: string | null; tab: string } | { ok: false; error: string; status: number } => {
      const student = db.students.find((s) => s.id === studentId && s.coachId === coachId);
      if (!student) return { ok: false, error: "找不到學員", status: 404 };
      const user = db.users.find((u) => u.studentId === student.id && u.role === "student");
      if (email !== undefined && email !== (user?.email ?? "")) {
        if (!EMAIL_RE.test(email)) return { ok: false, error: "Email 格式不正確", status: 400 };
        if (!user) return { ok: false, error: "這位學員沒有登入帳號，無法改 Email", status: 400 };
        if (db.users.some((u) => u.email === email && u.id !== user.id)) {
          return { ok: false, error: "這個 Email 已經有帳號了", status: 409 };
        }
        user.email = email;
      }
      if (name !== undefined) {
        student.name = name;
        if (user) user.name = name;
      }
      const sameLink = student.sheet?.spreadsheetId === spreadsheetId && student.sheet.tab === tab;
      if (!sameLink) {
        student.sheet = { spreadsheetId, tab, lastSyncedAt: null, lastError: null };
      }
      student.spreadsheetId = spreadsheetId;
      student.sheetUrl = sheetEditUrl(spreadsheetId);
      return { ok: true, name: student.name, email: user?.email ?? null, tab: student.sheet?.tab ?? tab };
    },
  );
  if (!saved.ok) return fail(saved.error, saved.status);
  return Response.json(saved);
}

/** 解除學生與試算表的連結。帳號與已匯入的課表保留，不刪除 Google 試算表。 */
export async function DELETE(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  if (!studentId) return fail("找不到學員", 404);
  const ok = await updateDb((db) => {
    const student = db.students.find((s) => s.id === studentId && s.coachId === coachId);
    if (!student) return false;
    delete student.sheet;
    return true;
  });
  if (!ok) return fail("找不到學員", 404);
  return Response.json({ ok: true });
}
