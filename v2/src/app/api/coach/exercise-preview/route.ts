import { NextResponse } from "next/server";
import type { Lift } from "@/lib/analytics";
import { requireRole } from "@/lib/auth";
import { isDateKey, todayTaipei, weekStart } from "@/lib/dates";
import { readDb } from "@/lib/db";
import { buildExerciseQuickPreview } from "@/lib/exercise-quick-preview";
import { fail } from "@/lib/http";
import { defaultPlanWeek } from "@/lib/program";

const VALID_LIFTS = new Set<Lift>(["squat", "bench", "deadlift"]);

/**
 * 教練端動作長按快速預覽（唯讀）：
 * 嚴格檢查教練登入與學員歸屬，只回傳目前選中學員、指定動作的紀錄與目前週期趨勢。
 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;

  const url = new URL(req.url);
  const studentId = (url.searchParams.get("studentId") ?? "").trim();
  const exercise = (url.searchParams.get("exercise") ?? "").trim();
  const rawWeek = url.searchParams.get("week");
  const rawLift = url.searchParams.get("lift");

  if (!studentId) return fail("缺少學員編號");
  if (!exercise || exercise.length > 100) return fail("缺少動作名稱");
  if (rawWeek && !isDateKey(rawWeek)) return fail("日期格式錯誤");
  const lift = rawLift && VALID_LIFTS.has(rawLift as Lift) ? (rawLift as Lift) : null;

  const result = await readDb((db) => {
    const owned = db.students.some((s) => s.id === studentId && s.coachId === gate.user.profileId);
    if (!owned) return null;
    const today = todayTaipei();
    const week = rawWeek ? weekStart(rawWeek) : defaultPlanWeek(db, studentId, today);
    return buildExerciseQuickPreview(db, studentId, exercise, { week, lift, today });
  });

  if (!result) return fail("找不到學員", 404);
  return NextResponse.json(result);
}
