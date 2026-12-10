import { describe, expect, it } from "vitest";
import { UNITS, getUnit, neighbours, METHODOLOGY_INTRO } from "./index";

// 教材自我檢核題數（來自 PDF：單元一到十一，最後是綜合自我檢核）
const SELF_CHECK_COUNTS = [5, 4, 6, 6, 4, 5, 5, 5, 6, 6, 4, 5];

describe("方法論教材資料", () => {
  it("12 個單元（單元一到十一加重點回顧），slug 不重複", () => {
    expect(UNITS).toHaveLength(12);
    expect(UNITS.map((u) => u.slug)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "review"]);
    expect(new Set(UNITS.map((u) => u.slug)).size).toBe(12);
  });

  it("各單元自我檢核題數與教材一致", () => {
    expect(UNITS.map((u) => u.selfCheck.length)).toEqual(SELF_CHECK_COUNTS);
  });

  it("單元 1–11 有核心機制與最適合情境", () => {
    for (const u of UNITS.slice(0, 11)) {
      expect(u.mechanism.length, u.slug).toBeGreaterThan(0);
      expect(u.bestFor.length, u.slug).toBeGreaterThan(0);
      expect(u.sections.length, u.slug).toBeGreaterThan(0);
    }
  });

  it("每個表格的每一列欄數都等於表頭欄數，沒有空儲存格以外的缺漏", () => {
    for (const u of UNITS) {
      for (const s of u.sections) {
        for (const b of s.blocks) {
          if (b.t !== "table") continue;
          for (const row of b.rows) expect(row, u.slug + " " + s.title).toHaveLength(b.columns.length);
          if (b.colTone) expect(b.colTone).toHaveLength(b.columns.length);
        }
      }
    }
  });

  it("單元二八種策略、單元十一對照表與檢核清單的列數", () => {
    const tables = (slug: string) => getUnit(slug)!.sections.flatMap((s) => s.blocks).filter((b) => b.t === "table");
    const strategy = tables("2").find((t) => t.t === "table" && t.columns[0] === "策略");
    expect(strategy && strategy.t === "table" && strategy.rows.length).toBe(8);
    const compare = tables("11")[0];
    expect(compare.t === "table" && compare.rows.length).toBe(9);
    const lists = getUnit("11")!.sections.flatMap((s) => s.blocks).filter((b) => b.t === "checklist");
    expect(lists).toHaveLength(1);
    expect(lists[0].t === "checklist" && lists[0].items.length).toBe(5);
  });

  it("上一個／下一個單元導覽", () => {
    expect(neighbours("1")).toEqual({ prev: undefined, next: UNITS[1] });
    expect(neighbours("review").next).toBeUndefined();
    expect(neighbours("review").prev?.slug).toBe("11");
    expect(neighbours("nope")).toEqual({ prev: undefined, next: undefined });
    expect(METHODOLOGY_INTRO.length).toBeGreaterThan(50);
  });
});
