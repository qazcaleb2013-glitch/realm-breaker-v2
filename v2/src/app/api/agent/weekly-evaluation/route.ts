import { NextResponse } from "next/server";
import { requireAgentAuth } from "@/lib/agent-auth";
import { isDateKey, weekStart } from "@/lib/dates";
import { mutateDb, newId } from "@/lib/db";
import { fail, jsonBody, str } from "@/lib/http";
import type { StudentWeeklyEvaluationRecord, WeeklyEvaluationEvent } from "@/lib/types";

function parseEvent(raw: unknown): WeeklyEvaluationEvent | null {
  if (raw === "weekly_report_ready" || raw === "cycle_complete") return raw;
  return null;
}

/**
 * Agent 寫回 AI 評估結果：`POST /api/agent/weekly-evaluation`
 * Body：`{ studentId, week, event, model, markdown }`
 * 每個 `studentId + week + event` 固定儲存一筆於 `db.studentWeeklyEvaluations`，重複送出時原地覆蓋。
 */
export async function POST(req: Request) {
  const gate = requireAgentAuth(req);
  if ("error" in gate) return gate.error;

  const body = await jsonBody(req);
  if (!body) return fail("Invalid JSON body", 400);

  const studentId = str(body.studentId, 100);
  if (!studentId) return fail("Missing studentId", 400);

  const rawWeek = typeof body.week === "string" ? body.week.trim() : "";
  if (!isDateKey(rawWeek)) return fail("Invalid week (expected YYYY-MM-DD)", 400);
  const week = weekStart(rawWeek);

  const event = parseEvent(body.event);
  if (!event) return fail("Invalid event (expected weekly_report_ready or cycle_complete)", 400);

  const model = str(body.model, 120);
  if (!model) return fail("Missing model", 400);

  const markdown = typeof body.markdown === "string" ? body.markdown.trim() : "";
  if (!markdown) return fail("Missing markdown", 400);
  if (markdown.length > 40_000) return fail("markdown exceeds 40000 characters", 400);

  const saved = await mutateDb(
    (db): StudentWeeklyEvaluationRecord | null => {
      if (!db.students.some((s) => s.id === studentId)) return null;
      const list = db.studentWeeklyEvaluations ?? (db.studentWeeklyEvaluations = []);
      const nowIso = new Date().toISOString();
      const existing = list.find(
        (r) => r.studentId === studentId && r.week === week && r.event === event,
      );
      if (existing) {
        existing.model = model;
        existing.markdown = markdown;
        existing.updatedAt = nowIso;
        return existing;
      }
      const created: StudentWeeklyEvaluationRecord = {
        id: newId("swe"),
        studentId,
        week,
        event,
        model,
        markdown,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      list.push(created);
      return created;
    },
    {
      skipWrite: (r) => r === null,
    },
  );

  if (!saved) return fail("Student not found", 404);
  return NextResponse.json({ ok: true, evaluation: saved });
}
