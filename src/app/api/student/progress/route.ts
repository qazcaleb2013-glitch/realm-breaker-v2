import { requireStudent } from "@/lib/auth";
import { buildProgress } from "@/lib/progress/payload";
import { viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const payload = await viewDb((db) => buildProgress(db, studentId));
  return Response.json(payload);
}
