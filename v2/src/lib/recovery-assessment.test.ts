import { describe, expect, it } from "vitest";
import { assess, parseInputs, type RecoveryInputs } from "@/lib/recovery-assessment";

const base: RecoveryInputs = { boneVsHeight: "mid", strengthBase: "mid", testosterone: "mid", naturalWeight: "mid", aerobic: "ok", stage: 3, mental: "mid", technique: "mid", volumeBase: "mid", squatBaseKg: null, note: "" };

describe("恢復力四元素評估", () => {
  it("單位增益尺度：三個條件加總分級", () => {
    expect(assess({ ...base, boneVsHeight: "high", strengthBase: "high", testosterone: "high" }, { age: 22, bodyweightKg: 80, trainingYears: 2 }).gain.level).toBe("high");
    expect(assess({ ...base, boneVsHeight: "low", strengthBase: "low", testosterone: "mid" }, { age: 22, bodyweightKg: 80, trainingYears: 2 }).gain.level).toBe("low");
    expect(assess(base, { age: 22, bodyweightKg: 80, trainingYears: 2 }).gain.level).toBe("mid");
  });
  it("深蹲頻率：年齡與自然體重調整，限在 1.5 至 3", () => {
    const ctx = (age: number) => ({ age, bodyweightKg: 80, trainingYears: 2 });
    expect(assess(base, ctx(22)).speed.recommended).toBe(2);
    expect(assess(base, ctx(17)).speed.recommended).toBe(2.5);
    expect(assess(base, ctx(28)).speed.recommended).toBe(1.5);
    expect(assess({ ...base, naturalWeight: "low" }, ctx(17)).speed.recommended).toBe(3);
    expect(assess({ ...base, naturalWeight: "high" }, ctx(28)).speed.recommended).toBe(1.5);
    expect(assess({ ...base, naturalWeight: "low" }, ctx(17)).speed.max).toBe(3);
  });
  it("體重級", () => {
    const w = (kg: number) => assess(base, { age: 22, bodyweightKg: kg, trainingYears: 2 }).speed.weightClass;
    expect(w(69.9)).toBe("70 公斤以下");
    expect(w(70)).toBe("70 至 85 公斤");
    expect(w(104)).toBe("85 至 105 公斤");
    expect(w(120)).toBe("120 公斤以上");
  });
  it("年齡窗口：27 歲後深蹲根基低於 200 公斤要警告", () => {
    expect(assess({ ...base, squatBaseKg: 150 }, { age: 30, bodyweightKg: 80, trainingYears: 1 }).ceiling.warnings.join()).toContain("年齡窗口");
    expect(assess({ ...base, squatBaseKg: 220 }, { age: 30, bodyweightKg: 80, trainingYears: 1 }).ceiling.warnings.join()).not.toContain("年齡窗口");
    expect(assess({ ...base, squatBaseKg: 150 }, { age: 24, bodyweightKg: 80, trainingYears: 1 }).ceiling.warnings.join()).not.toContain("年齡窗口");
  });
  it("缺資料時列出缺什麼", () => {
    expect(assess(base, { age: null, bodyweightKg: null, trainingYears: null }).missing).toHaveLength(3);
  });
  it("輸入驗證", () => {
    expect(parseInputs({}).errors.length).toBeGreaterThan(0);
    const ok = parseInputs({ ...base, squatBaseKg: "180" });
    expect(ok.value?.squatBaseKg).toBe(180);
    expect(parseInputs({ ...base, stage: 9 }).errors).toContain("力訓水平分階要選");
  });
});
