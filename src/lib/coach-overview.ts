import type { Database, Student } from "@/lib/domain";
import { resolveStudentSheetUrl } from "@/lib/student-sheets";
import { buildStudentToday, type TodayPayload } from "@/lib/session-view";

export interface CoachRosterItem {
  id: string;
  name: string;
  spreadsheetId: string | null;
  sheetUrl: string | null;
}

export interface CoachOverview extends TodayPayload {
  roster: CoachRosterItem[];
  spreadsheetId: string | null;
  sheetUrl: string | null;
}

/** 在學學員。舊資料若沒有 active，視為在學。 */
export function activeCoachStudents(db: Database, coachId: string): Student[] {
  return db.students.filter((student) => student.coachId === coachId && student.active !== false);
}

export function requestedStudentId(
  request: Request,
  body: Record<string, unknown> | null,
): string | null {
  const fromBody = typeof body?.studentId === "string" ? body.studentId.trim() : "";
  if (fromBody) return fromBody;
  const fromQuery = new URL(request.url).searchParams.get("studentId")?.trim() ?? "";
  return fromQuery || null;
}

function rosterItem(student: Student): CoachRosterItem {
  return {
    id: student.id,
    name: student.name,
    spreadsheetId: student.spreadsheetId?.trim() || student.sheet?.spreadsheetId?.trim() || null,
    sheetUrl: resolveStudentSheetUrl(student),
  };
}

/**
 * 教練今日課表。有 studentId 就用那位在學學員；沒有就用第一位。
 * 別人的學員、已停用、或不存在 → 拋出「找不到學員」。
 */
export function coachOverview(db: Database, coachId: string, studentId: string | null): CoachOverview {
  const roster = activeCoachStudents(db, coachId);
  const student = studentId ? roster.find((item) => item.id === studentId) : roster[0];
  if (!student) throw new Error("找不到學員");
  const today = buildStudentToday(db, student.id);
  return {
    ...today,
    roster: roster.map(rosterItem),
    spreadsheetId: student.spreadsheetId?.trim() || student.sheet?.spreadsheetId?.trim() || null,
    sheetUrl: resolveStudentSheetUrl(student),
  };
}
