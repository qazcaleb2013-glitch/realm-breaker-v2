import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { isDateKey } from "@/lib/dates";
import { mutateDb, newId, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import { canAccessStudent } from "@/lib/videos";
import type { Competition } from "@/lib/types";

/** 學員管理自己的比賽；教練用 studentId 管理自己學員的。 */
async function target(req: Request, bodyId?: string) {
  const user = await currentUser();
  if (!user) return { error: fail("請先登入", 401) } as const;
  const sid = user.role === "student" ? user.profileId : bodyId ?? new URL(req.url).searchParams.get("studentId") ?? "";
  const ok = await readDb((db) => canAccessStudent(db, user, sid));
  return ok ? ({ user, sid } as const) : ({ error: fail("找不到學員", 404) } as const);
}

const list = (competitions: Competition[] | undefined, sid: string) =>
  (competitions ?? []).filter((c) => c.studentId === sid).sort((a, b) => a.date.localeCompare(b.date));

/** 學員在教練公布前看不到試舉 */
async function view(sid: string, role: string) {
  const rows = await readDb((db) => list(db.competitions, sid));
  return role === "student" ? rows.map((c) => (c.attemptsPublished ? c : { ...c, attempts: undefined })) : rows;
}

export async function GET(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  return NextResponse.json({ competitions: await view(t.sid, t.user.role) });
}

/** 新增；帶 id 就是修改。 */
export async function PUT(req: Request) {
  const body = (await jsonBody(req)) ?? {};
  const t = await target(req, str(body.studentId, 100));
  if (t.error) return t.error;
  const name = str(body.name, 40);
  const date = body.date;
  if (!name) return fail("請填比賽名稱");
  if (!isDateKey(date)) return fail("日期格式錯誤");
  const id = str(body.id, 100);
  const g = (body.goal ?? {}) as Record<string, unknown>;
  const goal: Competition["goal"] = {};
  for (const k of ["squat", "bench", "deadlift"] as const) { const v = Number(g[k]); if (g[k] !== "" && g[k] != null && Number.isFinite(v) && v > 0 && v <= 500) goal[k] = v; }
  const fields = { name, date, weightClass: str(body.weightClass, 10), note: str(body.note, 200), goal };
  const ok = await mutateDb((db) => {
    db.competitions ??= [];
    const now = new Date().toISOString();
    if (id) {
      const old = db.competitions.find((c) => c.id === id && c.studentId === t.sid);
      if (!old) return false;
      Object.assign(old, fields, { updatedAt: now });
      return true;
    }
    db.competitions.push({ id: newId("comp"), studentId: t.sid, ...fields, createdBy: t.user.role, updatedAt: now });
    return true;
  });
  if (!ok) return fail("找不到這場比賽", 404);
  return NextResponse.json({ competitions: await view(t.sid, t.user.role) });
}

export async function DELETE(req: Request) {
  const t = await target(req);
  if (t.error) return t.error;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  await mutateDb((db) => { db.competitions = (db.competitions ?? []).filter((c) => !(c.id === id && c.studentId === t.sid)); });
  return NextResponse.json({ competitions: await view(t.sid, t.user.role) });
}
