import { requireStudent } from "@/lib/auth";
import { buildStudentToday } from "@/lib/session-view";
import { viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const payload = await viewDb((db) => buildStudentToday(db, studentId));
  return Response.json({ ...payload, notifications: [] });
}
