import { addDays, isoWeekStart } from "@/lib/date-utils";
import type { Database, TrainingDay } from "@/lib/domain";
import { todayInTaipei } from "@/lib/labels";

/**
 * 有課時：先對今天的日期，其次是本週還沒到的下一堂，再不然是本週最後一堂。
 * 本週完全沒有課時，維持原本的第一筆（舊的試算表同步把「今天要練的」放在最前面）。
 */
export function pickScheduledDay(days: TrainingDay[], today: string): TrainingDay | null {
  if (days.length === 0) return null;
  const exact = days.find((day) => day.date === today);
  if (exact) return exact;
  const start = isoWeekStart(today);
  const end = addDays(start, 6);
  const thisWeek = days
    .filter((day) => day.date >= start && day.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.dayNo - b.dayNo);
  if (thisWeek.length > 0) return thisWeek.find((day) => day.date >= today) ?? thisWeek[thisWeek.length - 1];
  return days[0];
}

/** 學員尚無課表時，回傳不寫入資料庫的空白佔位日（空狀態顯示用）。 */
export function dayOrPlaceholder(db: Database, studentId: string, coachId: string, today = todayInTaipei()): TrainingDay {
  const own = db.days.filter((day) => day.studentId === studentId);
  return (
    pickScheduledDay(own, today) ?? {
      id: `empty-${studentId}`,
      studentId,
      coachId,
      date: today,
      blockName: "尚未安排課表",
      phase: "gpp_bridge",
      weekNo: 0,
      dayNo: 0,
      isD2Day: false,
      earlyStopAcceptedIds: [],
    }
  );
}
