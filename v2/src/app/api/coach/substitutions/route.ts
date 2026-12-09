import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { substitutionLog } from "@/lib/substitutions";

/** 教練看某位學員用替代動作做的課。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const studentId = new URL(req.url).searchParams.get("studentId") ?? "";
  const data = await readDb((db) => {
    const s = db.students.find((x) => x.id === studentId && x.coachId === gate.user.profileId);
    return s ? { entries: substitutionLog(db, studentId) } : null;
  });
  return data ? NextResponse.json(data) : fail("找不到學員", 404);
}
