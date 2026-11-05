import { requireStudent } from "@/lib/auth";
import { listFor, parseCompetition, todayTaipei } from "@/lib/calendar/competitions";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb, viewDb } from "@/lib/store";

export async function GET() {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  return Response.json({ today: todayTaipei(), competitions: await viewDb((db) => listFor(db, id)) });
}

export async function POST(request: Request) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const id = gate.id;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const input = parseCompetition(body);
    const competitions = await updateDb((db) => {
      db.competitions ??= [];
      db.competitions.push({
        id: `comp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        studentId: id,
        ...input,
        acknowledged: [],
        createdAt: new Date().toISOString(),
      });
      return listFor(db, id);
    });
    return Response.json({ today: todayTaipei(), competitions });
  } catch (error) {
    return fail(messageOf(error));
  }
}
