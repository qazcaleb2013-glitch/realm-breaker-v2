import { requireCoach } from "@/lib/auth";
import { fail, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

/** 教練提醒：寫在學生課表最上方。空字串＝清除。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length > 500) return fail("提醒最多 500 字");
  const note = await updateDb((db) => {
    const student = db.students.find((s) => s.id === studentId && s.coachId === coachId);
    if (!student) return undefined;
    student.coachNote = text ? { text, updatedAt: new Date().toISOString() } : undefined;
    return student.coachNote ?? null;
  });
  if (note === undefined) return fail("找不到學員", 404);
  return Response.json({ coachNote: note });
}
