import { NextResponse } from "next/server";
import { adjustView, applyDecision, type DecisionInput } from "@/lib/adjust-decision";
import { requireRole } from "@/lib/auth";
import { todayTaipei } from "@/lib/dates";
import { mutateDb, newId, readDb } from "@/lib/db";
import { peekAdvice } from "@/lib/dynamic-adjust-ai";
import { fail, jsonBody, num, str } from "@/lib/http";

/**
 * 帶 studentId：那位學員今天的建議（規則即時回傳；AI 說明由 /api/coach/adjust/ai 另外載入）。
 * 不帶：所有學員裡今天有調整建議或已做決定的（只用規則版，避免撞 AI 的每分鐘上限）。
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const coachId = gate.user.profileId;
  const studentId = new URL(req.url).searchParams.get("studentId");
  const today = todayTaipei();
  const rows = await readDb((db) => db.students
    .filter((s) => s.coachId === coachId && (studentId ? s.id === studentId : s.active))
    .map((s) => ({ studentId: s.id, name: s.name, ...adjustView(db, s.id, today) })));
  if (studentId && !rows.length) return fail("找不到學員", 404);
  const students = rows
    .filter((r) => studentId || r.plan?.status === "adjusted" || r.decisions.length)
    .map((r) => ({ ...r, ...(studentId ? peekAdvice(r.studentId, r.plan) : { ai: null, aiPending: false }) }));
  return NextResponse.json({ students }, { headers: { "cache-control": "no-store" } });
}

/** 教練的決定：採用某個選項、照原課表、指定重量，或取消決定。 */
export async function POST(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = await jsonBody(req);
  const action = str(body?.action, 10) as DecisionInput["action"];
  if (!["accept", "keep", "custom", "clear"].includes(action)) return fail("不支援的操作");
  const input: DecisionInput = {
    prescriptionId: str(body?.prescriptionId, 100), action, optionId: str(body?.optionId, 20),
    seenLoadKg: body?.seenLoadKg === null ? null : num(body?.seenLoadKg) ?? undefined,
    loadKg: num(body?.loadKg),
  };
  const result = await mutateDb(
    (db) => applyDecision(db, gate.user.profileId, str(body?.studentId, 100), input, todayTaipei(), () => newId("ad")),
    { skipWrite: (r) => "error" in r },
  );
  return "error" in result ? fail(result.error, result.status) : NextResponse.json(result);
}
