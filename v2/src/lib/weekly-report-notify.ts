import { after } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { pushToUser } from "@/lib/push-server";
import type { StudentWeeklyReportRecord } from "@/lib/student-weekly-report";
import type { Database } from "@/lib/types";

/** 找出這位學員所屬教練的登入帳號 userId（供推播通知使用）。 */
export function coachUserIdForStudent(db: Database, studentId: string): string | null {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;
  return db.users.find((u) => u.role === "coach" && u.profileId === student.coachId)?.id ?? null;
}

/**
 * 學員首次完成當週全部排定課表時，在背景推播通知教練（若教練已訂閱 Web Push）。
 * 測試環境（NODE_ENV === "test" 或 VITEST）嚴格不發送任何真實推播。
 */
export function notifyCoachWeeklyReport(
  req: Request,
  coachUserId: string | null,
  record: StudentWeeklyReportRecord | null,
): void {
  if (!coachUserId || !record) return;
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return;
  const origin = appOrigin(req);
  const subject = origin.startsWith("https://") ? origin : "mailto:noreply@example.com";
  const url = `/coach/report?studentId=${encodeURIComponent(record.studentId)}&week=${encodeURIComponent(record.week)}`;
  const body = `${record.report.studentName}已完成 ${record.report.weekLabel} 課表（${record.report.completion.doneDays}/${record.report.completion.plannedDays} 天），點此查看完整週報`;
  try {
    after(async () => {
      try {
        await pushToUser(
          coachUserId,
          {
            title: "📊 學員週報已出爐",
            body: body.slice(0, 160),
            tag: `weekly-report-${record.studentId}-${record.week}`,
            url,
          },
          subject,
          86400,
        );
      } catch {
        /* 推播失敗不影響學員操作 */
      }
    });
  } catch {
    /* 非 request scope 呼叫時安全略過 */
  }
}
