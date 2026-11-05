import { describe, expect, it } from "vitest";
import {
  nextSession,
  parseActual,
  parseRange,
  parseRbProgram,
  parseRbRpe,
  parseTarget,
} from "./rb-program-parser";

const HEADER = [
  "日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)",
  "身體狀態／備註", "末組重量(kg)", "末組RPE", "末組目標RPE",
];

describe("parseActual（學生寫的實際重量）", () => {
  it.each([
    ["190*6 @6", 3, 6, 190, 6],
    ["210 @6.5/6/6", 3, 3, 210, 6.5],
    ["175 @5", 3, 3, 175, 5],
    ["150+5 @6.5", 3, 3, 155, 6.5],
    ["152.5 @10（最後一下結構跑掉)", 1, 1, 152.5, 10],
  ])("%s", (raw, hint, count, firstLoad, firstRpe) => {
    const sets = parseActual(raw, hint);
    expect(sets).toHaveLength(count);
    expect(sets[0]).toEqual({ loadKg: firstLoad, rpe: firstRpe });
  });

  it("pairs several loads with per-set RPEs", () => {
    expect(parseActual("60/65*2 @6/6.5/6.5-7", 3)).toEqual([
      { loadKg: 60, rpe: 6 },
      { loadKg: 65, rpe: 6.5 },
      { loadKg: 65, rpe: 7 },
    ]);
  });

  it("treats a load range as a ramp", () => {
    expect(parseActual("197.5-207.5 @6.5", 3).map((s) => s.loadKg)).toEqual([197.5, 207.5]);
  });

  it("returns nothing for skipped or empty sets", () => {
    expect(parseActual("X", 3)).toEqual([]);
    expect(parseActual("", 3)).toEqual([]);
    expect(parseActual("Bw @6.5", 1)).toEqual([{ loadKg: null, rpe: 6.5 }]);
  });
});

describe("small parsers", () => {
  it("parses RPE, taking the higher value of a range", () => {
    expect(parseRbRpe("@6 ")).toBe(6);
    expect(parseRbRpe("6.5-7")).toBe(7);
    expect(parseRbRpe("重複TOP")).toBeNull();
  });

  it("parses load ranges and targets", () => {
    expect(parseRange("187.5–197.5")).toEqual([187.5, 197.5]);
    expect(parseRange("")).toBeNull();
    expect(parseTarget("×0.90")).toEqual({ kind: "pct", pct: 0.9 });
    expect(parseTarget("重複TOP")).toEqual({ kind: "repeatTop" });
    expect(parseTarget("6.0")).toEqual({ kind: "rpe", rpe: 6 });
  });
});

describe("parseRbProgram", () => {
  const rows = [
    ["REALM BREAKER · 境破訓練系統 · WEEK 5–10"],
    [],
    ["容量部分推進規則（百分比）"],
    ["WEEK 6 · 力量推進 2／6 · 5 次頂組"],
    ["DAY 4　賽推 2°（節奏推）"],
    HEADER,
    ["", "4-2-0 Tempo 賽推", "1", "2", "6.0", "132.5–137.5", "140 @6", "4 秒下", "140", "6", "6"],
    ["", "站姿肩推", "3", "7", "6.0", "", "50 @6"],
    ["DAY 5　深蹲頂組 + 賽推 3°（容量日）"],
    HEADER,
    ["", "低槓深蹲 頂組", "1", "5", "7.5", "220–230", "", "", "", "", "7.5"],
    ["", "負重平板支撐", "3", "40秒", "7.0"],
    ["", "賽推 back-off", "2–4", "5", "×0.90", "135–140"],
    [],
    ["WEEK 7 · 力量推進 3／6"],
    ["DAY 1　深蹲量組"],
    HEADER,
    ["", "低槓深蹲（量組）", "3–6", "5", "6.5", "207.5–217.5", "", "3–6 組", "", "", "6.5"],
  ];

  it("splits weeks, days and exercises", () => {
    const program = parseRbProgram(rows);
    expect(program.title).toContain("境破訓練系統");
    expect(program.sessions.map((s) => [s.weekNo, s.dayNo, s.done])).toEqual([
      [6, 4, true],
      [6, 5, false],
      [7, 1, false],
    ]);
  });

  it("reads each exercise's prescription", () => {
    const day5 = parseRbProgram(rows).sessions[1];
    expect(day5.exercises[0]).toMatchObject({
      name: "低槓深蹲 頂組",
      setsMin: 1,
      reps: 5,
      target: { kind: "rpe", rpe: 7.5 },
      loadMinKg: 220,
      loadMaxKg: 230,
    });
    expect(day5.exercises[1]).toMatchObject({ reps: null, repsText: "40秒", loadMinKg: null });
    expect(day5.exercises[0].cells).toEqual({ row: 11, actualCol: 6, lastLoadCol: 8, lastRpeCol: 9 });
    expect(day5.exercises[1].cells).toMatchObject({ row: 12, lastLoadCol: -1 });
    expect(day5.exercises[2]).toMatchObject({ setsMin: 2, setsMax: 4, target: { kind: "pct", pct: 0.9 } });
  });

  it("finds the next session to train", () => {
    expect(nextSession(parseRbProgram(rows))).toMatchObject({ weekNo: 6, dayNo: 5 });
  });
});
