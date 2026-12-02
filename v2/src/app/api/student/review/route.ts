import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { isDateKey, todayTaipei } from "@/lib/dates";
import { fail } from "@/lib/http";
import { reviewLastWeek } from "@/lib/last-time";

/** 回顧上週課表（唯讀）：上一個日曆週每一天的課與自己的記錄。 */
export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const q = new URL(req.url).searchParams.get("date");
  if (q && !isDateKey(q)) return fail("日期格式錯誤");
  const sid = gate.user.profileId;
  const data = await readDb((db) => reviewLastWeek(db, sid, q ?? todayTaipei()));
  return NextResponse.json(data);
}
