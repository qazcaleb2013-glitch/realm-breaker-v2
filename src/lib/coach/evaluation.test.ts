import { describe, expect, it } from "vitest";
import { buildStudentEvaluation } from "@/lib/coach/evaluation";
import { postDiscussionMessage } from "@/lib/discussion";
import type { Database } from "@/lib/domain";

const TODAY = "2026-11-12";

function emptyDb(): Database {
  return { users: [], students: [], coaches: [], days: [], prescriptions: [], setLogs: [], readiness: [], decisions: [], notifications: [] };
}

/** 加一堂課：一個深蹲動作 3 組，done 決定有沒有做完；rpe 是實際 RPE。 */
function addDay(db: Database, date: string, opts: { done: boolean; rpe?: number; load?: number }) {
  const id = `day-${date}`;
  db.days.push({ id, studentId: "s1", coachId: "c1", date, blockName: "b", phase: "base_strength", weekNo: 1, dayNo: 1, isD2Day: false, earlyStopAcceptedIds: [] });
  db.prescriptions.push({
    id: `rx-${date}`, dayId: id, studentId: "s1", exercise: "低槓深蹲", cue: "", order: 1, isMainLift: true, defaultSets: 3, reps: 5,
    loadRangeMinKg: 100, loadRangeMaxKg: 100, maxExtraSets: 0, volumeMode: "anchored", scheme: "standard", targetRpe: 7, plannedLoadKg: 100, previousLoadKg: null,
  });
  const sets = opts.done ? 3 : 1;
  for (let i = 0; i < sets; i += 1) {
    db.setLogs.push({
      id: `set-${date}-${i}`, prescriptionId: `rx-${date}`, studentId: "s1", setNo: i + 1, isWorkingSet: true, loadKg: opts.load ?? 100, reps: 5,
      rpe: opts.rpe ?? 7, qualityOk: null, note: "", completedAt: `${date}T01:00:00Z`,
    });
  }
}

describe("數據評估", () => {
  it("沒有資料時只說資料不足", () => {
    const evaluation = buildStudentEvaluation(emptyDb(), "s1", TODAY);
    expect(evaluation.findings.map((finding) => finding.title)).toContain("資料不足");
    expect(evaluation.weeks).toHaveLength(8);
  });

  it("完成率：只算已到期的課，缺課會升為警示", () => {
    const db = emptyDb();
    addDay(db, "2026-11-02", { done: true });
    addDay(db, "2026-11-04", { done: false });
    addDay(db, "2026-11-06", { done: false });
    addDay(db, "2026-11-20", { done: false }); // 未來的課不算缺課
    const evaluation = buildStudentEvaluation(db, "s1", TODAY);
    expect(evaluation.adherence).toMatchObject({ recentPlanned: 3, recentDone: 1 });
    expect(evaluation.findings.find((finding) => finding.title === "完成率偏低")?.level).toBe("alert");
  });

  it("RPE 近 2 週明顯高於目標會警示", () => {
    const db = emptyDb();
    addDay(db, "2026-11-03", { done: true, rpe: 8.5 });
    addDay(db, "2026-11-10", { done: true, rpe: 8.5 });
    const evaluation = buildStudentEvaluation(db, "s1", TODAY);
    expect(evaluation.weeks[evaluation.weeks.length - 1].rpeBias).toBe(1.5);
    expect(evaluation.findings.find((finding) => finding.title.startsWith("RPE 明顯"))?.level).toBe("alert");
  });

  it("未回覆提問排在最前面", () => {
    const db = emptyDb();
    addDay(db, "2026-11-10", { done: true });
    postDiscussionMessage(db, { studentId: "s1", authorRole: "student", authorName: "小呂", text: "膝蓋痛" });
    const evaluation = buildStudentEvaluation(db, "s1", TODAY);
    expect(evaluation.findings[0].title).toContain("提問");
  });

  it("e1RM 比近 8 週最佳低 5% 以上算退步", () => {
    const db = emptyDb();
    addDay(db, "2026-10-20", { done: true, load: 140 });
    addDay(db, "2026-11-10", { done: true, load: 120 });
    const evaluation = buildStudentEvaluation(db, "s1", TODAY);
    expect(evaluation.findings.map((finding) => finding.title)).toContain("蹲舉 e1RM 退步");
  });
});
