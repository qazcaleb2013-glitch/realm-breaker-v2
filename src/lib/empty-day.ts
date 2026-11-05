import type { Database, TrainingDay } from "@/lib/domain";
import { todayInTaipei } from "@/lib/labels";

/** 學員尚無課表時，回傳不寫入資料庫的空白佔位日（空狀態顯示用）。 */
export function dayOrPlaceholder(db: Database, studentId: string, coachId: string): TrainingDay {
  return (
    db.days.find((d) => d.studentId === studentId) ?? {
      id: `empty-${studentId}`,
      studentId,
      coachId,
      date: todayInTaipei(),
      blockName: "尚未安排課表",
      phase: "gpp_bridge",
      weekNo: 0,
      dayNo: 0,
      isD2Day: false,
      earlyStopAcceptedIds: [],
    }
  );
}
