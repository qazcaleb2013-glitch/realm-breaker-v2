import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { fail, jsonBody, num, str } from "@/lib/http";
import { RM_REPS, studentRecords } from "@/lib/records";
import { canAccessStudent } from "@/lib/videos";

/** 學員看／改自己的；教練用 studentId 看／改自己的學員。 */
async function target(req: Request, bodyId?: string) {
  const user = await currentUser();
  if (!user) return { error: fail("請先登入", 401) } as const;
  const sid = user.role === "student" ? user.profileId : bodyId ?? new URL(req.url).searchParams.get("studentId") ?? "";
  const ok = await readDb((db) => canAccessStudent(db, user, sid));
  return ok ? ({ user, sid } as const) : ({ error: fail("找不到學員", 404) } as const);
}

export async function GET(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  return NextResponse.json({ records: await readDb((db) => studentRecords(db, t.sid)) });
}

/** 新增或修改：同一動作同一次數只留一筆（覆蓋自動統計值） */
export async function PUT(req: Request) {
  const body = (await jsonBody(req)) ?? {};
  const t = await target(req, str(body.studentId, 100));
  if (t.error) return t.error;
  const exercise = str(body.exercise, 40);
  const reps = num(body.reps);
  const kg = num(body.kg);
  const date = body.date;
  if (!exercise) return fail("請填動作名稱");
  if (reps === null || !(RM_REPS as readonly number[]).includes(reps)) return fail("次數只能是 1、3、5、8、10");
  if (kg === null || kg <= 0 || kg > 700) return fail("重量要在 0～700 kg 之間");
  if (!isDateKey(date)) return fail("日期格式錯誤");
  if (date > todayTaipei()) return fail("日期不能是未來");
  await mutateDb((db) => {
    db.repRecords ??= [];
    const rec = { id: "", studentId: t.sid, exercise, reps, kg: Math.round(kg * 100) / 100, date, note: str(body.note, 200), updatedBy: t.user.role, updatedAt: new Date().toISOString() };
    const old = db.repRecords.find((r) => r.studentId === t.sid && r.exercise === exercise && r.reps === reps);
    if (old) Object.assign(old, { ...rec, id: old.id });
    else db.repRecords.push({ ...rec, id: newId("rec") });
  });
  return NextResponse.json({ records: await readDb((db) => studentRecords(db, t.sid)) });
}

/** 刪除手動紀錄（回到自動統計） */
export async function DELETE(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  await mutateDb((db) => { db.repRecords = (db.repRecords ?? []).filter((r) => !(r.id === id && r.studentId === t.sid)); });
  return NextResponse.json({ records: await readDb((db) => studentRecords(db, t.sid)) });
}
