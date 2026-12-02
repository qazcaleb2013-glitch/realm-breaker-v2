import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, newId, readDb } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { fail, jsonBody, num } from "@/lib/http";

const score = (v: unknown) => {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

export async function GET() {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const rows = await readDb((db) =>
    db.readiness.filter((r) => r.studentId === sid).sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
  );
  return NextResponse.json({ readiness: rows });
}

export async function POST(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const sid = gate.user.profileId;
  const body = await jsonBody(req);
  const sleep = score(body?.sleep), soreness = score(body?.soreness), stress = score(body?.stress), mood = score(body?.mood);
  if (sleep === null || soreness === null || stress === null || mood === null) return fail("四項都要填 1–5 分");
  const bw = num(body?.bodyweightKg);
  if (bw !== null && (bw < 20 || bw > 400)) return fail("體重需在 20–400 kg");
  const date = isDateKey(body?.date) ? body.date : todayTaipei();

  const row = await mutateDb((db) => {
    const found = db.readiness.find((r) => r.studentId === sid && r.date === date);
    const next = { id: found?.id ?? newId("rd"), studentId: sid, date, bodyweightKg: bw, sleep, soreness, stress, mood };
    if (found) Object.assign(found, next);
    else db.readiness.push(next);
    return next;
  });
  return NextResponse.json({ readiness: row });
}
