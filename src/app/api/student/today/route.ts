import { requireStudent } from "@/lib/auth";
import { buildStudentToday } from "@/lib/session-view";
import { maybeAutoSync } from "@/lib/sheet-sync";
import { viewDb } from "@/lib/store";

export async function GET(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  await maybeAutoSync(studentId);
  const dayId = new URL(request.url).searchParams.get("dayId") ?? undefined;
  const payload = await viewDb((db) => buildStudentToday(db, studentId, dayId));
  return Response.json({ ...payload, notifications: [] });
}
