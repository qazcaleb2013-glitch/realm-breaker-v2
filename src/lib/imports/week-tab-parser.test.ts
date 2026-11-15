import { describe, expect, it } from "vitest";
import { parseWeekSchedule, selectScheduleWeek } from "./week-tab-parser";

const HEADER = ["日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)", "備註"];

describe("本週 WEEK／DAY", () => {
  const rows = [
    ["境界滅殺者"],
    ["WEEK 6 · 力量"],
    ["DAY 1　深蹲量組"],
    HEADER,
    ["", "低槓深蹲", "4", "5", "7", "180-190", ""],
    ["", "腿推", "3", "10", "7", ""],
    ["DAY 2　臥推"],
    HEADER,
    ["", "賽推", "3", "5", "8", "100–110", ""],
    ["", "負重平板撐", "3", "40秒", "7", ""],
    ["WEEK 7 · 下一週"],
    ["DAY 1　深蹲"],
    HEADER,
    ["", "低槓深蹲", "3", "3", "8", "200", "210 @8"],
  ];

  it("treats repeated headers as the same week, and DAY as sessions inside it", () => {
    const parsed = parseWeekSchedule(rows);
    expect(parsed.layout).toBe("week-day");
    expect(parsed.sessions.map((session) => [session.weekNo, session.dayNo, session.title])).toEqual([
      [6, 1, "深蹲量組"],
      [6, 2, "臥推"],
      [7, 1, "深蹲"],
    ]);
    expect(parsed.sessions[0].exercises.map((exercise) => exercise.name)).toEqual(["低槓深蹲", "腿推"]);
    expect(parsed.sessions[0].exercises[0]).toMatchObject({
      setsMin: 4,
      reps: 5,
      targetRpe: 7,
      loadMinKg: 180,
      loadMaxKg: 190,
    });
    expect(parsed.sessions[1].exercises.map((exercise) => exercise.name)).toEqual(["賽推", "負重平板撐"]);
    expect(parsed.sessions[1].exercises[1]).toMatchObject({ reps: null, repsText: "40秒" });
    expect(parsed.sessions[1].exercises[1].cue).toContain("每組 40秒");
    expect(parsed.notes.some((note) => note.includes("40秒"))).toBe(false);
  });

  it("keeps a load range and does not start a new week on the second header", () => {
    const day2 = parseWeekSchedule(rows).sessions[1];
    expect(day2.weekNo).toBe(6);
    expect(day2.exercises[0]).toMatchObject({ loadMinKg: 100, loadMaxKg: 110, targetRpe: 8 });
  });

  it("selects the unfinished week when later weeks exist", () => {
    const parsed = parseWeekSchedule(rows);
    expect(parsed.sessions[2].done).toBe(true);
    const picked = selectScheduleWeek(parsed);
    expect(picked.sessions.map((session) => session.weekNo)).toEqual([6, 6]);
    expect(picked.notes.some((note) => note.includes("第 6 週"))).toBe(true);
  });

  it("reads 3MRS from the sets cell", () => {
    const parsed = parseWeekSchedule([
      ["WEEK 1"],
      ["DAY 1"],
      ["動作", "組數", "次數", "目標RPE", "建議重量(kg)"],
      ["潘德雷划船", "3（MRS）", "10", "6", ""],
      ["直腿硬舉", "3", "8", "4", "112.5"],
    ]);
    expect(parsed.sessions).toHaveLength(1);
    expect(parsed.sessions[0].exercises[0]).toMatchObject({ scheme: "3mrs", setsMin: 3, reps: 10, cue: "3MRS" });
    expect(parsed.sessions[0].exercises[1]).toMatchObject({ loadMinKg: 112.5, loadMaxKg: 112.5, reps: 8 });
  });
});

describe("本週 compact W1", () => {
  const rows = [
    ["", "W1", "動作", "組數", "次數", "重量", "Rpe", "備註"],
    ["", "1", "高槓深蹲", "1", "5", "190", "7"],
    ["", "", "", "3", "6", "*0.85", "6.5"],
    ["", "", "中距臥推", "3", "6", "", "7"],
    [],
    ["", "2", "地板臥推", "3", "7", "", "6.5"],
    ["", "W2", "動作", "組數", "次數", "重量", "Rpe", "備註"],
    ["", "1", "深蹲", "3", "5", "180", "8"],
  ];

  it("reads week from W1 and the day number, not from each header", () => {
    const parsed = parseWeekSchedule(rows);
    expect(parsed.layout).toBe("compact");
    expect(parsed.sessions.map((session) => [session.weekNo, session.dayNo, session.exercises.map((exercise) => exercise.name)])).toEqual([
      [1, 1, ["高槓深蹲", "高槓深蹲", "中距臥推"]],
      [1, 2, ["地板臥推"]],
      [2, 1, ["深蹲"]],
    ]);
    const squat = parsed.sessions[0].exercises[0];
    const backoff = parsed.sessions[0].exercises[1];
    expect(squat).toMatchObject({ setsMin: 1, reps: 5, loadMinKg: 190, targetRpe: 7 });
    expect(backoff).toMatchObject({ setsMin: 3, reps: 6, loadMinKg: 162.5, loadMaxKg: 162.5, targetRpe: 6.5 });
  });

  it("imports the first week when progress cannot be told apart, and says so", () => {
    const picked = selectScheduleWeek(parseWeekSchedule(rows));
    expect(picked.sessions.every((session) => session.weekNo === 1)).toBe(true);
    expect(picked.notes.some((note) => note.includes("先匯入第 1 週"))).toBe(true);
  });

  it("honors a coach-picked week", () => {
    const picked = selectScheduleWeek(parseWeekSchedule(rows), 2);
    expect(picked.sessions.map((session) => session.weekNo)).toEqual([2]);
  });
});

describe("上次重量", () => {
  it("prefers 上次重量 and 上次RPE columns over leaving them empty", () => {
    const parsed = parseWeekSchedule([
      ["WEEK 3"],
      ["DAY 1"],
      ["動作", "組數", "次數", "目標RPE", "建議重量(kg)", "上次重量", "上次RPE"],
      ["低槓深蹲", "4", "5", "8", "180-190", "175", "7.5"],
    ]);
    expect(parsed.sessions[0].exercises[0]).toMatchObject({
      previousLoadKg: 175,
      previousRpe: 7.5,
    });
  });
});

describe("本週 empty and unparseable", () => {
  it("returns no sessions for an empty tab like 冠霖", () => {
    expect(parseWeekSchedule([]).sessions).toEqual([]);
    expect(parseWeekSchedule([["備賽"]]).layout).toBe("empty");
    const headerOnly = parseWeekSchedule([
      ["備賽"],
      ["", "動作", "組數", "次數", "重量", "RPE", "使用重量"],
      ["1"],
    ]);
    expect(headerOnly.sessions).toEqual([]);
    expect(headerOnly.notes.some((note) => note.includes("沒有可排的動作"))).toBe(true);
  });

  it("keeps a timed row (1min) instead of skipping it", () => {
    const parsed = parseWeekSchedule([
      ["", "W1", "動作", "組數", "次數", "重量", "Rpe"],
      ["", "1", "高槓深蹲", "3", "5", "180", "8"],
      ["", "", "負重平板撐", "3", "1min", "", ""],
      ["", "", "引體", "3", "8", "", "7"],
    ]);
    expect(parsed.sessions[0].exercises.map((exercise) => exercise.name)).toEqual(["高槓深蹲", "負重平板撐", "引體"]);
    expect(parsed.notes.some((note) => note.includes("1min") && note.includes("略過"))).toBe(false);
  });

  it("skips a row whose reps are not reps, and keeps the rest of the day", () => {
    const parsed = parseWeekSchedule([
      ["", "W1", "動作", "組數", "次數", "重量", "Rpe"],
      ["", "1", "高槓深蹲", "3", "5", "180", "8"],
      ["", "", "負重平板撐", "3", "看狀況", "", ""],
      ["", "", "引體", "3", "8", "", "7"],
    ]);
    expect(parsed.sessions[0].exercises.map((exercise) => exercise.name)).toEqual(["高槓深蹲", "引體"]);
    expect(parsed.notes.some((note) => note.includes("看狀況") && note.includes("略過"))).toBe(true);
  });
});
