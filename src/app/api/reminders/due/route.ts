import { readSessionUser } from "@/lib/auth";
import { dueReport, todayTaipei } from "@/lib/calendar/competitions";
import { fail } from "@/lib/request";
import { viewDb } from "@/lib/store";

/**
 * 今日到期的比賽提醒（T-n 依 remindDaysBefore）。
 * - 學生 session：只回自己的。
 * - 教練 session：全部（coach.items 彙總）。
 * - 排程輪詢：設定環境變數 REMINDER_TOKEN 後以 `?token=` 或 `Authorization: Bearer` 帶入，回全部。
 * 可加 `?date=YYYY-MM-DD` 測試其他日子。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  const today = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayTaipei();
  const token = process.env.REMINDER_TOKEN;
  const given = url.searchParams.get("token") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (token && given === token) return Response.json(await viewDb((db) => dueReport(db, today)));
  const user = await readSessionUser();
  if (!user) return fail("請先登入", 401);
  if (user.role === "coach") return Response.json(await viewDb((db) => dueReport(db, today)));
  const sid = user.studentId ?? "";
  return Response.json(await viewDb((db) => {
    const r = dueReport(db, today, sid);
    return { today: r.today, timezone: r.timezone, student: r.student };
  }));
}
