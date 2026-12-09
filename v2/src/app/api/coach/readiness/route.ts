import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";

/** 教練只讀：只能看自己的學員。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const rows = await readDb((db) =>
    db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)
      ? db.readiness.filter((r) => r.studentId === sid).sort((a, b) => a.date.localeCompare(b.date)).slice(-14)
      : null,
  );
  return rows ? NextResponse.json({ readiness: rows }) : fail("找不到學員", 404);
}
