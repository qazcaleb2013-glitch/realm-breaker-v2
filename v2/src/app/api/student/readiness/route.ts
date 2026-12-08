import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { addDays, isDateKey, todayTaipei } from "@/lib/dates";
import { fail, jsonBody } from "@/lib/http";
import { parseReadiness } from "@/lib/readiness";

export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const rows = await readDb((db) =>
    db.readiness.filter((r) => r.studentId === sid).sort((a, b) => a.date.localeCompare(b.date)).slice(-60),
  );
  return NextResponse.json({ readiness: rows });
}

/** 同一天再次送出會覆蓋當天的紀錄。 */
export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = (await jsonBody(req)) ?? {};
  const { value, errors } = parseReadiness(body);
  if (errors.length || !value) return fail(errors.join("；"));
  const today = todayTaipei();
  const date = isDateKey(body.date) ? body.date : today;
  if (date > today || date < addDays(today, -14)) return fail("只能填寫或修改近 14 天的狀態");

  const row = await mutateDb((db) => {
    const found = db.readiness.find((r) => r.studentId === sid && r.date === date);
    const next = { id: found?.id ?? newId("rd"), studentId: sid, date, ...value };
    if (found) Object.assign(found, next);
    else db.readiness.push(next);
    return next;
  });
  return NextResponse.json({ readiness: row });
}
