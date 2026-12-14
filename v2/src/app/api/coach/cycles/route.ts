import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { parseCycle } from "@/lib/cycles";
import { mutateDb, newId, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { defaultCycleStart } from "@/lib/program";
import { fail, jsonBody, str } from "@/lib/http";
import type { Database } from "@/lib/types";

const own = (db: Database, coachId: string, studentId: string) =>
  db.students.some((s) => s.id === studentId && s.coachId === coachId);

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const rows = await readDb((db) =>
    own(db, gate.user.profileId, sid) ? db.cycles.filter((c) => c.studentId === sid).sort((a, b) => a.startWeek.localeCompare(b.startWeek)) : null);
  return rows ? NextResponse.json({ cycles: rows }) : fail("找不到學員", 404);
}

/**
 * 新增週期。沒指定開始週時從「本週」開始，不再自動接在最後一個週期後面：
 * 以前預設接在後面，學員有幾個沒刪的舊週期，新週期就會落在幾個月後，排好的課跟著跑到那一週，像是不見了。
 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  const { value, error } = parseCycle(body);
  if (!value) return fail(error ?? "格式錯誤");
  const cycle = await mutateDb((db) => {
    if (!own(db, gate.user.profileId, sid)) return null;
    const c = { id: newId("cyc"), studentId: sid, ...value, startWeek: value.startWeek ?? defaultCycleStart(todayTaipei()) };
    db.cycles.push(c);
    return c;
  });
  return cycle ? NextResponse.json({ cycle }) : fail("找不到學員", 404);
}

/** 修改週期（名稱、開始週、長度） */
export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const id = str(body.id, 100);
  const { value, error } = parseCycle(body);
  if (!value) return fail(error ?? "格式錯誤");
  const cycle = await mutateDb((db) => {
    const c = db.cycles.find((x) => x.id === id);
    if (!c || !own(db, gate.user.profileId, c.studentId)) return null;
    const { startWeek, ...rest } = value;
    Object.assign(c, rest, startWeek ? { startWeek } : {});
    return c;
  });
  return cycle ? NextResponse.json({ cycle }) : fail("找不到週期", 404);
}

/** 刪除週期（不刪已排好的課） */
export async function DELETE(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const ok = await mutateDb((db) => {
    const c = db.cycles.find((x) => x.id === id);
    if (!c || !own(db, gate.user.profileId, c.studentId)) return false;
    db.cycles = db.cycles.filter((x) => x.id !== id);
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到週期", 404);
}
