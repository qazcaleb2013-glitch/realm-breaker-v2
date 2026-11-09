import { requireStudent } from "@/lib/auth";
import { buildBodyComp } from "@/lib/body-comp";
import { viewDb } from "@/lib/store";

/** 體組成趨勢。寫入仍走 `/api/student/health`，與晨間監測共用同一筆。 */
export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const studentId = gate.id;
  const payload = await viewDb((db) => buildBodyComp(db, studentId));
  return Response.json(payload);
}
