import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const rows = await readDb((db) =>
    db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId) ? db.threads.filter((t) => t.studentId === sid) : null);
  return rows ? NextResponse.json({ threads: rows }) : fail("找不到學員", 404);
}

export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const sid = str(body?.studentId, 100), text = str(body?.text, 1000);
  if (!text) return fail("請輸入內容");
  const post = await mutateDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return null;
    const t = { id: newId("th"), studentId: sid, authorRole: "coach" as const, authorName: gate.user.name, text, at: new Date().toISOString() };
    db.threads.push(t);
    return t;
  });
  return post ? NextResponse.json({ thread: post }) : fail("找不到學員", 404);
}
