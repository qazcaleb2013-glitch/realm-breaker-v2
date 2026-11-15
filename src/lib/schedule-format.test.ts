import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/imports/sheet-log-parser";
import { parseWeekSchedule } from "@/lib/imports/week-tab-parser";
import { assessScheduleFormat, canonicalTemplateCsv, toCanonicalCsv } from "@/lib/schedule-format";

const COMPACT = [
  ["日期", "W1", "動作", "組數", "次數", "重量", "Rpe"],
  ["", "1", "高槓深蹲", "3", "5", "180", "8"],
  ["", "", "負重平板撐", "3", "1min", "", ""],
  ["", "2", "賽推", "3-4", "5", "100-110", "7"],
];

describe("標準格式", () => {
  it("範本本身就是標準格式，且讀得回來", () => {
    const rows = parseCsv(canonicalTemplateCsv());
    const report = assessScheduleFormat(rows);
    expect(report.issues).toEqual([]);
    expect(report.canonical).toBe(true);
    expect(report.sessions).toBe(3);
    expect(parseWeekSchedule(rows).sessions[1].exercises[1]).toMatchObject({ reps: null, repsText: "40秒" });
  });

  it("舊版面（W1＋日編號、欄名不同）判定為不標準並列出原因", () => {
    const report = assessScheduleFormat(COMPACT);
    expect(report.layout).toBe("compact");
    expect(report.canonical).toBe(false);
    expect(report.issues.join("\n")).toContain("WEEK n");
    expect(report.issues.join("\n")).toContain("目標RPE");
  });

  it("空表給出說明", () => {
    const report = assessScheduleFormat([["備賽"]]);
    expect(report.layout).toBe("empty");
    expect(report.canonical).toBe(false);
    expect(report.issues).toHaveLength(1);
  });

  it("被略過的列也算問題", () => {
    const rows = parseCsv(canonicalTemplateCsv());
    rows[4][3] = "看狀況";
    const report = assessScheduleFormat(rows);
    expect(report.canonical).toBe(false);
    expect(report.issues.join("\n")).toContain("略過");
  });

  it("轉成標準格式後通過檢查，內容不變", () => {
    const before = parseWeekSchedule(COMPACT);
    const csv = toCanonicalCsv(COMPACT);
    const rows = parseCsv(csv);
    expect(assessScheduleFormat(rows).canonical).toBe(true);
    const after = parseWeekSchedule(rows);
    const pick = (sessions: typeof before.sessions) =>
      sessions.map((s) => ({
        week: s.weekNo,
        day: s.dayNo,
        ex: s.exercises.map((e) => [e.name, e.setsMin, e.setsMax, e.reps, e.repsText, e.targetRpe, e.loadMinKg, e.loadMaxKg]),
      }));
    expect(pick(after.sessions)).toEqual(pick(before.sessions));
  });
});
