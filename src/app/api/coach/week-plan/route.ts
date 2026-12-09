import { requireCoach } from "@/lib/auth";
import { listTopSets } from "@/lib/coach/videos";
import { cycleForWeek } from "@/lib/cycles";
import { addDays } from "@/lib/date-utils";
import { todayInTaipei } from "@/lib/labels";
import { fail, messageOf, readJson } from "@/lib/request";
import { progressionContext } from "@/lib/rpe-progression";
import { resolveWeekStart } from "@/lib/sheet-sync";
import { updateDb, viewDb } from "@/lib/store";
import { checkWeekPlan, loadWeekPlan, planKeyFor, readWeekPlan } from "@/lib/week-plan";
import { applyWeekSchedule } from "@/lib/week-schedule";

function ownStudent(db: { students: { id: string; coachId: string; name: string }[] }, studentId: string, coachId: string) {
  const student = db.students.find((item) => item.id === studentId && item.coachId === coachId);
  if (!student) throw new Error("找不到學員");
  return student;
}

/** 讀某位學員某一週的課表（給教練課表頁編輯）。週起始日預設台北本週一。 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const url = new URL(request.url);
  const studentId = url.searchParams.get("studentId") ?? "";
  try {
    const weekStart = resolveWeekStart(todayInTaipei(), url.searchParams.get("weekStart") ?? undefined);
    const payload = await viewDb((db) => {
      const student = ownStudent(db, studentId, gate.id);
      return {
        studentName: student.name,
        ...loadWeekPlan(db, studentId, weekStart),
        lastWeekTopSets: listTopSets(db, studentId, addDays(weekStart, -7), addDays(weekStart, -1)),
        progression: progressionContext(db, studentId, weekStart),
      };
    });
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}

/**
 * 存某位學員某一週的課表。跟試算表「本週」同一套解析與寫入：
 * 只替換這位學員、這一週由網站／試算表排進來的課；學員已記的組數保留。
 */
export async function PUT(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  const studentId = typeof body.studentId === "string" ? body.studentId : "";
  try {
    const today = todayInTaipei();
    const weekStart = resolveWeekStart(today, typeof body.weekStart === "string" && body.weekStart ? body.weekStart : undefined);
    const plan = readWeekPlan(body.plan);
    const checked = checkWeekPlan(plan);
    if (checked.errors.length) return Response.json({ error: "課表還有地方要修正", errors: checked.errors }, { status: 400 });
    const payload = await updateDb((db) => {
      const student = ownStudent(db, studentId, gate.id);
      const cycle = cycleForWeek(db, studentId, weekStart);
      const phase = cycle?.cycle.phase;
      // 有週期時，第幾週一律照週期算（畫面也是這樣顯示），不採用送進來的數字。
      if (cycle) for (const session of checked.sessions) session.weekNo = Math.min(52, cycle.weekInCycle);
      const result = applyWeekSchedule(db, studentId, checked.sessions, {
        weekStart,
        today,
        notes: [],
        phase,
        keyFor: planKeyFor(db, studentId, weekStart),
      });
      return {
        result,
        studentName: student.name,
        ...loadWeekPlan(db, studentId, weekStart),
        lastWeekTopSets: listTopSets(db, studentId, addDays(weekStart, -7), addDays(weekStart, -1)),
        progression: progressionContext(db, studentId, weekStart),
      };
    });
    return Response.json(payload);
  } catch (error) {
    const message = messageOf(error);
    return fail(message, message === "找不到學員" ? 404 : 400);
  }
}
