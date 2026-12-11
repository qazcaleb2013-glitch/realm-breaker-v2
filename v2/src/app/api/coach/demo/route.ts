import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { loadDemoData } from "@/lib/demo-data";
import { mutateDb } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { fail, jsonBody, str } from "@/lib/http";
import { DEMO_DATA_ENABLED } from "@/lib/features";

/**
 * 載入完整示範資料（12 週課表＋學員記錄＋狀態數據），只動指定的這位學員。
 * 會清掉這位學員原有的課表、紀錄、週期與狀態（影片不動），所以前端會先請教練確認。
 */
export async function POST(req: Request) {
  if (!DEMO_DATA_ENABLED) return fail("示範資料功能沒有開啟", 403);
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const body = (await jsonBody(req)) ?? {};
  const sid = str(body.studentId, 100);
  if (body.confirm !== true) return fail("需要確認才會執行：這會清掉這位學員原有的課表與紀錄");
  const result = await mutateDb((db) => {
    if (!db.students.some((s) => s.id === sid && s.coachId === gate.user.profileId)) return null;
    return loadDemoData(db, sid, todayTaipei());
  });
  return result ? NextResponse.json({ ok: true, ...result }) : fail("找不到學員", 404);
}
