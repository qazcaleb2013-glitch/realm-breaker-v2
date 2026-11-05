import { requireStudent } from "@/lib/auth";
import { buildStudentToday } from "@/lib/session-view";
import { maybeAutoSync } from "@/lib/sheet-sync";
import { viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  await maybeAutoSync(studentId);
  const payload = await viewDb((db) => buildStudentToday(db, studentId));
  return Response.json({ ...payload, notifications: [] });
}
