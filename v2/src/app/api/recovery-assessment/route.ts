import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail, jsonBody } from "@/lib/http";
import { ageOn } from "@/lib/profile";
import { assess, parseInputs, type Context } from "@/lib/recovery-assessment";
import type { Student } from "@/lib/types";
import { canAccessStudent } from "@/lib/videos";

function context(s: Student, today: string): Context {
  const p = s.profile;
  const year = Number(today.slice(0, 4));
  return {
    age: p?.birthDate ? ageOn(p.birthDate, today) : null,
    bodyweightKg: p?.bodyweightKg ?? null,
    trainingYears: p?.trainingSinceYear ? Math.max(0, year - p.trainingSinceYear) : null,
  };
}

/** 恢復力四元素評估（教練用，只給建議）。GET 讀取並算出結果；PUT 儲存教練填的條件。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const today = todayTaipei();
  const out = await readDb((db) => {
    if (!canAccessStudent(db, gate.user, sid)) return null;
    const s = db.students.find((x) => x.id === sid);
    if (!s) return null;
    const a = s.recoveryAssessment;
    return { inputs: a?.inputs ?? null, updatedAt: a?.updatedAt ?? null, result: a ? assess(a.inputs, context(s, today)) : null };
  });
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}

export async function PUT(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const sid = new URL(req.url).searchParams.get("studentId") ?? "";
  const { value, errors } = parseInputs((await jsonBody(req)) ?? {});
  if (!value) return fail(errors.join("；"));
  const today = todayTaipei();
  const out = await mutateDb((db) => {
    if (!canAccessStudent(db, gate.user, sid)) return null;
    const s = db.students.find((x) => x.id === sid);
    if (!s) return null;
    s.recoveryAssessment = { inputs: value, updatedAt: new Date().toISOString() };
    return { inputs: value, updatedAt: s.recoveryAssessment.updatedAt, result: assess(value, context(s, today)) };
  });
  return out ? NextResponse.json(out) : fail("找不到學員", 404);
}
