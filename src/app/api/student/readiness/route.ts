import { dayOrPlaceholder } from "@/lib/empty-day";
import { requireStudent } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { buildStudentToday } from "@/lib/session-view";
import { updateDb } from "@/lib/store";
import {
  READINESS_RANGES,
  metricError,
  readNumber,
  type ReadinessMetricKey,
} from "@/lib/validate";

export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");

  const keys = Object.keys(READINESS_RANGES) as ReadinessMetricKey[];
  const values = {} as Record<ReadinessMetricKey, number>;
  for (const key of keys) {
    const value = readNumber(body[key]);
    const message = metricError(key, value);
    if (message) return fail(message);
    values[key] = value as number;
  }
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > 300) return fail("備註請少於 300 字");

  try {
    const payload = await updateDb((db) => {
      const student = db.students.find((item) => item.id === studentId);
      if (!student) throw new Error("找不到學員");
      const day = dayOrPlaceholder(db, studentId, student.coachId);
      const existing = db.readiness.find(
        (item) => item.studentId === studentId && item.date === day.date,
      );
      const entry = {
        id: existing?.id ?? crypto.randomUUID(),
        studentId,
        date: day.date,
        ...values,
        note,
      };
      // Replace (not merge) so legacy 1–5 score fields are dropped.
      db.readiness = db.readiness.filter((item) => item !== existing);
      db.readiness.push(entry);
      const view = buildStudentToday(db, studentId);
      return { ...view, notifications: [] };
    });
    return Response.json(payload);
  } catch (error) {
    return fail(messageOf(error));
  }
}
