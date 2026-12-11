import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { requireRole, secret } from "@/lib/auth";
import { sealText } from "@/lib/secret-box";
import { mutateDb, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { sampleDays, stableId } from "@/lib/seed";
import { applyPlan } from "@/lib/plan";
import { todayTaipei, weekStart } from "@/lib/dates";
import { renameStudent } from "@/lib/rename-student";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const cid = gate.user.profileId;
  const students = await readDb((db) =>
    db.students.filter((s) => s.coachId === cid && s.active).map((s) => {
      const lastSet = db.sets.filter((x) => x.studentId === s.id).map((x) => x.at).sort().pop() ?? null;
      return {
        id: s.id, name: s.name, coachNote: s.coachNote, targetWeightKg: s.targetWeightKg ?? null, lastActivity: lastSet,
        email: db.users.find((u) => u.role === "student" && u.profileId === s.id)?.email ?? "",
        openAdjustments: db.adjustments.filter((a) => a.studentId === s.id && a.status !== "accepted" && !a.coachReply).length,
        rejected: db.adjustments.filter((a) => a.studentId === s.id && a.status === "rejected" && !a.coachReply).length,
        questions: db.threads.filter((t) => t.studentId === s.id).slice(-1).filter((t) => t.authorRole === "student").length,
      };
    }),
  );
  return NextResponse.json({ students });
}

/** 教練新增學員：建立學員資料與登入帳號。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const name = str(body.name, 40);
  const email = str(body.email, 200).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!name) return fail("請輸入學員姓名");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Email 格式不正確");
  if (password.length < 6) return fail("密碼至少 6 個字元");

  const hash = bcrypt.hashSync(password, 10);
  const created = await mutateDb((db) => {
    if (db.users.some((u) => u.email === email)) return null;
    const id = stableId("stu", email);
    db.students.push({ id, coachId: gate.user.profileId, name, active: true, coachNote: "", targetWeightKg: null });
    db.users.push({ id: stableId("user", email), email, passwordHash: hash, passwordEnc: sealText(password, secret()), name, role: "student", profileId: id });
    // 預設課表：本週的示範課（週一、三、五），學員登入就能看到怎麼記錄；教練可再修改
    applyPlan(db, id, weekStart(todayTaipei()), sampleDays(weekStart(todayTaipei())), 1);
    return { id, name, email };
  });
  return created ? NextResponse.json({ student: created }) : fail("這個 Email 已經有帳號", 409);
}

/** 教練改學員名字：學員資料、登入帳號顯示名稱、學員以前留言的署名一起改。 */
export async function PATCH(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const id = str(body.studentId, 100);
  const name = str(body.name, 40);
  if (!name) return fail("請輸入學員姓名");
  const ok = await mutateDb((db) => renameStudent(db, gate.user.profileId, id, name));
  return ok ? NextResponse.json({ ok: true, name }) : fail("找不到學員", 404);
}
