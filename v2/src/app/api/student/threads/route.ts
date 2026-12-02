import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";

export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  return NextResponse.json({ threads: await readDb((db) => db.threads.filter((t) => t.studentId === sid)) });
}

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const text = str((await jsonBody(req))?.text, 1000);
  if (!text) return fail("請輸入內容");
  const post = await mutateDb((db) => {
    const t = { id: newId("th"), studentId: gate.user.profileId, authorRole: "student" as const, authorName: gate.user.name, text, at: new Date().toISOString() };
    db.threads.push(t);
    return t;
  });
  return NextResponse.json({ thread: post });
}
