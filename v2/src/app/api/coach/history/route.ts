import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { applyHistory, assignWeeks, importedTo, removeHistory } from "@/lib/history-import";
import { HISTORY_SOURCES, historySource } from "@/lib/history-sources";

/** 列出可匯入的舊課表，以及每份目前接在哪位學員、名字對得上的學員。 */
export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const cid = gate.user.profileId;
  const data = await readDb((db) => {
    const students = db.students.filter((s) => s.coachId === cid && s.active).map((s) => ({ id: s.id, name: s.name }));
    const sources = HISTORY_SOURCES.map((f) => {
      const rows = assignWeeks(f);
      const to = importedTo(db, f.key);
      return {
        key: f.key, name: f.name, spreadsheet: f.source.spreadsheet, tabs: f.tabs.map((t) => t.tab),
        sessions: rows.length, weeks: (rows.at(-1)?.week ?? -1) + 1,
        sets: f.tabs.reduce((a, t) => a + t.sessions.reduce((b, s) => b + s.exercises.reduce((c, e) => c + e.sets.length, 0), 0), 0),
        bodyRecords: f.body.length,
        importedTo: to ? { id: to, name: db.students.find((s) => s.id === to)?.name ?? "" } : null,
        nameMatch: students.find((s) => s.name.trim() === f.name.trim())?.id ?? null,
      };
    });
    return { students, sources };
  });
  return NextResponse.json(data);
}

/** 匯入或重新匯入：{ key, target: 學員 id 或 "new", confirm: true } */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const file = historySource(str(body.key, 40));
  if (!file) return fail("找不到這份舊課表", 404);
  const target = str(body.target, 100);
  if (!target) return fail("請選要接到哪位學員");
  if (body.confirm !== true) return fail("需要確認才會匯入");
  const r = await mutateDb((db) => applyHistory(db, file, gate.user.profileId, target, todayTaipei()));
  if ("error" in r) return fail(r.error, 404);
  return NextResponse.json({
    ok: true, studentId: r.studentId, studentName: r.studentName, created: r.created,
    days: r.build.days.length, sets: r.build.sets.length, from: r.build.firstDate, to: r.build.lastDate,
  });
}

/** 移除某份舊課表匯入的資料：{ key, confirm: true }。只刪匯入進來的，不動學員原本的課表。 */
export async function DELETE(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const file = historySource(str(body.key, 40));
  if (!file) return fail("找不到這份舊課表", 404);
  if (body.confirm !== true) return fail("需要確認才會移除");
  const cid = gate.user.profileId;
  const removed = await mutateDb((db) => {
    const to = importedTo(db, file.key);
    if (to && !db.students.some((s) => s.id === to && s.coachId === cid)) return null;
    return removeHistory(db, file.key);
  });
  return removed === null ? fail("找不到學員", 404) : NextResponse.json({ ok: true, removedDays: removed });
}
