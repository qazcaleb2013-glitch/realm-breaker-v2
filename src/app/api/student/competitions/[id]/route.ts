import { requireStudent } from "@/lib/auth";
import { daysUntil, listFor, parseCompetition, todayTaipei } from "@/lib/calendar/competitions";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const sid = gate.id;
  const { id } = await ctx.params;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const competitions = await updateDb((db) => {
      const c = (db.competitions ?? []).find((x) => x.id === id && x.studentId === sid);
      if (!c) throw new Error("找不到比賽");
      if (body.acknowledge === true) {
        const d = daysUntil(c.date, todayTaipei());
        c.acknowledged = [...new Set([...(c.acknowledged ?? []), d])];
      } else {
        const input = parseCompetition(body);
        if (input.date !== c.date) c.acknowledged = [];
        Object.assign(c, { time: undefined, location: undefined, notes: undefined }, input, {
          updatedAt: new Date().toISOString(),
        });
      }
      return listFor(db, sid);
    });
    return Response.json({ today: todayTaipei(), competitions });
  } catch (error) {
    return fail(messageOf(error));
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const gate = await requireStudent();
  if (gate.error) return gate.error;
  const sid = gate.id;
  const { id } = await ctx.params;
  const competitions = await updateDb((db) => {
    db.competitions = (db.competitions ?? []).filter((x) => !(x.id === id && x.studentId === sid));
    return listFor(db, sid);
  });
  return Response.json({ today: todayTaipei(), competitions });
}
