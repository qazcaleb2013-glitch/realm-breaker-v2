import { NextResponse } from "next/server";
import { requireAgentAuth } from "@/lib/agent-auth";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { defaultReportWeek } from "@/lib/student-weekly-report";
import { buildAgentWeeklyContext } from "@/lib/weekly-context";
import type { WeeklyEvaluationEvent } from "@/lib/types";

function parseEvent(raw: string): WeeklyEvaluationEvent | null {
  if (!raw || raw === "weekly_report_ready") return "weekly_report_ready";
  if (raw === "cycle_complete") return "cycle_complete";
  return null;
}

/**
 * Agent 專用端點：`GET /api/agent/weekly-context?studentId=&week=&event=`
 * 驗證 `Authorization: Bearer <RB_AGENT_TOKEN>`（未設定回 503，不符回 401）。
 * 未帶 `studentId` 時回傳學員索引清單供檢索；帶 `studentId` 時回傳該學員指定週次的完整週評估資料包。
 */
export async function GET(req: Request) {
  const gate = requireAgentAuth(req);
  if ("error" in gate) return gate.error;

  const sp = new URL(req.url).searchParams;
  const studentId = (sp.get("studentId") ?? "").trim();
  const rawWeek = (sp.get("week") ?? "").trim();
  const rawEvent = (sp.get("event") ?? "").trim();

  const event = parseEvent(rawEvent);
  if (!event) {
    return fail("Invalid event (expected weekly_report_ready or cycle_complete)", 400);
  }
  if (rawWeek && !isDateKey(rawWeek)) {
    return fail("Invalid week format (expected YYYY-MM-DD)", 400);
  }

  const today = todayTaipei();

  if (!studentId) {
    const directory = await readDb((db) => ({
      students: db.students.map((s) => ({
        id: s.id,
        name: s.name,
        active: s.active,
        defaultWeek: defaultReportWeek(db, s.id, today),
      })),
    }));
    return NextResponse.json(directory);
  }

  const bundle = await readDb((db) =>
    buildAgentWeeklyContext(db, studentId, rawWeek || null, event, today),
  );
  if (!bundle) return fail("Student not found", 404);
  return NextResponse.json(bundle);
}
