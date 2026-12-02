import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const cid = gate.user.profileId;
  const students = await readDb((db) =>
    db.students.filter((s) => s.coachId === cid && s.active).map((s) => {
      const lastSet = db.sets.filter((x) => x.studentId === s.id).map((x) => x.at).sort().pop() ?? null;
      return {
        id: s.id, name: s.name, coachNote: s.coachNote, lastActivity: lastSet,
        openAdjustments: db.adjustments.filter((a) => a.studentId === s.id && a.status !== "accepted" && !a.coachReply).length,
        rejected: db.adjustments.filter((a) => a.studentId === s.id && a.status === "rejected" && !a.coachReply).length,
        questions: db.threads.filter((t) => t.studentId === s.id).slice(-1).filter((t) => t.authorRole === "student").length,
      };
    }),
  );
  return NextResponse.json({ students });
}
