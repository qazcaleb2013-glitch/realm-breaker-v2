import { requireCoach } from "@/lib/auth";
import { fail, messageOf, readJson } from "@/lib/request";
import { syncCoachWeek, syncStudentFromSheet, type SyncWeekOptions } from "@/lib/sheet-sync";
import { viewDb } from "@/lib/store";

function weekOptions(body: Record<string, unknown> | null): SyncWeekOptions | { error: string } {
  const weekStart = typeof body?.weekStart === "string" ? body.weekStart.trim() : "";
  const rawWeek = body?.weekNo;
  let weekNo: number | undefined;
  if (rawWeek != null && rawWeek !== "") {
    const parsed = typeof rawWeek === "number" ? rawWeek : Number(rawWeek);
    if (!Number.isInteger(parsed)) return { error: "週次請填 1 到 52 的整數" };
    weekNo = parsed;
  }
  const csv = typeof body?.csv === "string" ? body.csv : undefined;
  return {
    ...(weekStart ? { weekStart } : {}),
    ...(weekNo != null ? { weekNo } : {}),
    ...(csv != null ? { csv } : {}),
  };
}

/** 教練按「同步本週」：讀取學生試算表的「本週」，或貼上該分頁的 CSV。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const coachId = gate.id;
  const body = await readJson(request);
  const options = weekOptions(body);
  if ("error" in options) return fail(options.error);

  if (body?.all === true) {
    if (options.csv != null) return fail("一次只能貼一位學員的 CSV");
    const result = await syncCoachWeek(coachId, {
      ...(options.weekStart ? { weekStart: options.weekStart } : {}),
      ...(options.weekNo != null ? { weekNo: options.weekNo } : {}),
    });
    return Response.json(result);
  }

  const studentId = typeof body?.studentId === "string" ? body.studentId : "";
  const mine = await viewDb((db) => db.students.some((student) => student.id === studentId && student.coachId === coachId));
  if (!mine) return fail("找不到學員", 404);
  if (options.csv != null && !options.csv.trim()) return fail("請貼上「本週」分頁的 CSV");
  try {
    const result = await syncStudentFromSheet(studentId, options);
    return Response.json(result);
  } catch (error) {
    return fail(messageOf(error));
  }
}
