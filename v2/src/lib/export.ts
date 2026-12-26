import { programLabel } from "@/lib/program";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

export const SET_HEADER = ["學員", "課表日期", "第幾週／第幾天", "課表動作", "實際動作（替代）", "組別", "類型", "重量 kg", "次數", "RPE", "RIR", "技術力竭", "測試組", "記錄時間"];

/** 指定學員的全部訓練組，依日期、動作順序、組別排好，一組一列。 */
export function setRows(db: Database, studentIds: string[]): (string | number | boolean | null)[][] {
  const ids = new Set(studentIds);
  const out: { key: string; row: (string | number | boolean | null)[] }[] = [];
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    if (!ids.has(s.studentId)) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const student = db.students.find((x) => x.id === s.studentId);
    out.push({
      key: `${s.studentId}|${day.date}|${String(rx.order).padStart(3, "0")}|${String(s.setNo).padStart(3, "0")}`,
      row: [
        student?.name ?? "", day.date, programLabel(db, s.studentId, day.date), rx.exercise, s.substitute ?? "",
        s.setNo, s.isWorking ? "正式組" : "熱身", s.loadKg, s.reps, s.rpe, s.rir ?? "",
        s.mrs === null || s.mrs === undefined ? "" : s.mrs ? "到了" : "沒到", s.isTest ? "是" : "", s.at,
      ],
    });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key)).map((x) => x.row);
}
