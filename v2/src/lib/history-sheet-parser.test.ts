import { describe, expect, it } from "vitest";
import { normalizeExercise, parseActual, parseBodyTab, parsePlanned, parseReps, parseRpe, parseTab } from "./history-sheet-parser";

describe("儲存格解析", () => {
  it("實際重量：每組重量與 @RPE", () => {
    expect(parseActual("130/135/140 @4/4-5/5", null)).toMatchObject({ loads: [130, 135, 140], rpes: [4, 4.5, 5] });
    expect(parseActual("105,100", null).loads).toEqual([105, 100]);
    expect(parseActual("190*6 @6", null).loads).toHaveLength(6);
  });
  it("實際重量：組×次、AMRAP、啞鈴一對、磅", () => {
    const a = parseActual("96 2x10 @4 / Amrap x30", null);
    expect(a.loads).toEqual([96, 96, 96]);
    expect(a.reps).toEqual([10, 10, 30]);
    expect(parseActual("35kg x2 @6", null)).toMatchObject({ loads: [35], rpes: [6] });
    expect(parseActual("60;28/75;35/75;35", null).loads).toEqual([28, 35, 35]);
    expect(parseActual("50lbs x2", null).loads).toEqual([22.5]);
    expect(parseActual("Set1:85 set2,3:90", null).loads).toEqual([85, 90]);
    expect(parseActual("55（插銷", null).loads).toEqual([55]);
  });
  it("建議重量：區間取中、百分比、磅", () => {
    expect(parsePlanned("180-190", null)).toEqual([185]);
    expect(parsePlanned("100 90*3", null)).toEqual([100, 90, 90, 90]);
    expect(parsePlanned("90%", 110)).toEqual([100]);
    expect(parsePlanned("*0.8", 152.5)).toEqual([122.5]);
    expect(parsePlanned("70lb", null)).toEqual([32.5]);
    expect(parsePlanned("依RPE", null)).toEqual([]);
  });
  it("次數、RPE、動作名稱", () => {
    expect([parseReps("8+"), parseReps("8-12"), parseReps("Amrap"), parseReps("依RPE")]).toEqual([8, 8, null, null]);
    expect([parseRpe("≤5"), parseRpe("7到8"), parseRpe("×0.90"), parseRpe("6-")]).toEqual([5, 7.5, null, 5.5]);
    expect(normalizeExercise("深蹲 · 容量日 第1組")).toBe("深蹲");
    expect(normalizeExercise("SSB深蹲 (Top組)")).toBe("SSB深蹲");
    expect(normalizeExercise("低槓深蹲（量組）")).toBe("低槓深蹲");
  });
});

describe("每組不同重量的寫法", () => {
  it("用 - 連起來的每組重量，*N 是那組做的次數", () => {
    expect(parseActual("20-22.5-22.5", null).loads).toEqual([20, 22.5, 22.5]);
    const r = parseActual("25*10-20*10-15", null);
    expect(r.loads).toEqual([25, 20, 15]);
    expect(r.reps).toEqual([10, 10, null]);
    expect(parseActual("5-5-Bw", null).loads).toEqual([5, 5, null]);
    expect(parseActual("2007-8-8", null).loads).toEqual([7, 8, 8]); // 試算表誤轉成日期
    expect(parsePlanned("110-115-117.5", null)).toEqual([110, 115, 117.5]);
    expect(parsePlanned("110-120", null)).toEqual([115]); // 兩個數字還是範圍
  });
  it("「N組：重量」分段寫法，單位只寫一次也算", () => {
    expect(parseActual("1set：92.5、4set：100", null).loads).toEqual([92.5, 100, 100, 100, 100]);
    expect(parseActual("1組18，2組22.5kg", null).loads).toEqual([18, 22.5, 22.5]);
    expect(parseActual("1組：Bw、2～3組：25lbs", null).loads).toEqual([null, 12.5, 12.5]);
    expect(parseActual("1組：25、2組：50lbs", null).loads).toEqual([12.5, 22.5, 22.5]);
    expect(parseActual("Set1:85 set2,3:90", null).loads).toEqual([85, 90]);
  });
  it("自重加負重只記自重，負重寫在備註", () => {
    const r = parseActual("1set：Bw+15、2set：20+Bw", null);
    expect(r.loads).toEqual([null, null, null]);
    expect(r.notes).toEqual(["自重加 15 kg（重量只記自重）", "自重加 20 kg（重量只記自重）"]);
  });
});

describe("分頁解析", () => {
  it("舊式：使用重量有填就照實際重量，RPE 欄是目標", () => {
    const rows = [
      ["W1", "動作", "組數", "次數", "重量", "RPE", "累計疲勞度", "使用重量"],
      ["1", "高槓深蹲", "3", "6", "", "6", "", "105,100"],
      ["", "引體向上", "3", "10", "", "6"],
      [],
      ["2", "中握距臥推", "1", "6", "", "6", "", "77.5"],
      ["", "", "3", "6", "90%", "6", "", "70"],
    ];
    const t = parseTab("2", rows);
    expect(t.actualMode).toBe(true);
    expect(t.sessions).toHaveLength(2);
    expect(t.sessions[0].exercises[0].sets.map((s) => s.loadKg)).toEqual([105, 100, 100]);
    expect(t.sessions[0].exercises[0].sets[0].rpe).toBeNull();
    expect(t.sessions[0].exercises[0].targetRpe).toBe(6);
    expect(t.sessions[1].exercises[0].sets.map((s) => s.loadKg)).toEqual([77.5, 70, 70, 70]);
  });
  it("舊式：沒有實際重量欄就把重量欄當紀錄（冠霖的規則）", () => {
    const t = parseTab("工作表2", [["W1", "動作", "組數", "次數", "重量", "", "RPE", "累計疲勞度", "使用重量"], ["D1", "高槓深蹲", "3", "5", "130", "", "6"], ["", "Spoto臥推", "1", "3", "90", "", "7"]]);
    expect(t.actualMode).toBe(false);
    expect(t.sessions[0].exercises.map((e) => e.sets[0].loadKg)).toEqual([130, 90]);
  });
  it("12 週日誌：WEEK／DAY 分段，只收有填實際重量的課", () => {
    const head = ["日期", "動  作", "組數", "次數", "目標\nRPE", "建議重量\n(kg)", "實際重量\n(kg)", "身體狀態 / 備注"];
    const rows = [
      ["REALM BREAKER"], ["WEEK  1"], ["  DAY 1"], head,
      ["10/05", "Ssb深蹲", "1", "10", "5", "100", "101 @5"],
      ["", "", "3+", "10", "6", "90", "90"],
      [], [],
      ["", "啞鈴斜板划船", "3mrs", "15", "", "", "16"],
      ["  DAY 2"], head,
      ["", "窄距臥推", "1", "10", "5", "70"],
      ["WEEK  2"], ["  DAY 1"], head,
      ["", "Ssb深蹲", "3", "10", "5", "95", "95"],
    ];
    const t = parseTab("工作表1", rows);
    expect(t.actualMode).toBe(true);
    expect(t.sessions.map((s) => [s.weekLabel, s.dayLabel])).toEqual([["WEEK 1", "DAY 1"], ["WEEK 2", "DAY 1"]]);
    const sq = t.sessions[0].exercises[0];
    expect(sq.sets.map((s) => s.loadKg)).toEqual([101, 90, 90, 90]);
    expect(sq.sets[0].rpe).toBe(5);
    expect(t.sessions[0].exercises[1].scheme).toBe("3mrs");
  });
});

describe("身體紀錄", () => {
  it("只收有年份的日期", () => {
    const r = parseBodyTab([["日期", "體重 kg", "腰圍 cm", "熱量紀錄", "入睡時間", "睡眠時間", "步數"], ["27/7/2026", "91.7", "90", "中", "9:20", "9h 30m", "10438"], ["10/5", "81.25"]]);
    expect(r.body).toEqual([{ date: "2026-07-27", bodyweightKg: 91.7, waistCm: 90, sleepHours: 9.5, restingHrBpm: null, hrvMs: null, steps: 10438 }]);
    expect(r.skippedNoYear).toBe(1);
  });
});
