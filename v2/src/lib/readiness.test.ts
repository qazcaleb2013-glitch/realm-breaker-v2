import { describe, expect, it } from "vitest";
import { parseReadiness, recent } from "./readiness";
import type { Readiness } from "./types";

describe("parseReadiness", () => {
  it("客觀數據與主觀分數都可以只填部分", () => {
    const r = parseReadiness({ sleepHours: "7.5", hrv: 62, restingHr: "", soreness: 2 });
    expect(r.errors).toEqual([]);
    expect(r.value).toMatchObject({ sleepHours: 7.5, hrv: 62, restingHr: null, gripKg: null, soreness: 2, stress: null });
  });
  it("全部空白不算有效紀錄", () => {
    expect(parseReadiness({}).errors).toEqual(["至少填一項"]);
  });
  it("超出範圍逐條列出", () => {
    const r = parseReadiness({ sleepHours: 30, hrv: 1, gripKg: 200, mood: 9 });
    expect(r.errors).toHaveLength(4);
  });
  it("主觀分數必須是整數", () => {
    expect(parseReadiness({ stress: 2.5 }).errors[0]).toContain("整數");
  });
  it("不是數字的字串會被擋下", () => {
    expect(parseReadiness({ hrv: "abc" }).errors[0]).toContain("數字");
  });
});

describe("recent", () => {
  it("依日期排序、跳過缺值、取最後 N 筆", () => {
    const base = { studentId: "s", sleepHours: null, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null } as const;
    const rows: Readiness[] = [
      { ...base, id: "b", date: "2026-11-03", hrv: 60 },
      { ...base, id: "a", date: "2026-11-01", hrv: 55 },
      { ...base, id: "c", date: "2026-11-02", hrv: null },
    ];
    expect(recent(rows, "hrv", 14)).toEqual([{ date: "2026-11-01", value: 55 }, { date: "2026-11-03", value: 60 }]);
  });
});

describe("腰圍、蛋白質、碳水", () => {
  it("腰圍 40–200 cm；蛋白質和碳水存成整數克", () => {
    const r = parseReadiness({ waistCm: "82.5", proteinG: "151.6", carbsG: 240.2 });
    expect(r.errors).toEqual([]);
    expect(r.value).toMatchObject({ waistCm: 82.5, proteinG: 152, carbsG: 240 });
  });
  it("超出範圍會擋下", () => {
    expect(parseReadiness({ waistCm: 20 }).errors[0]).toContain("腰圍");
    expect(parseReadiness({ proteinG: 900 }).errors[0]).toContain("蛋白質");
    expect(parseReadiness({ carbsG: -5 }).errors[0]).toContain("碳水");
  });
});

describe("步數", () => {
  it("存成整數，範圍 0–100000", () => {
    expect(parseReadiness({ steps: "8234.6" }).value?.steps).toBe(8235);
    expect(parseReadiness({ steps: 120000 }).errors).toHaveLength(1);
    expect(parseReadiness({ steps: -5 }).errors).toHaveLength(1);
  });
});
