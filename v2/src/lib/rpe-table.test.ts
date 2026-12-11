import { describe, expect, it } from "vitest";
import { defaultGrid, e1rmByTable, gridPct, loadByTable, monotoneGrid, normalizeGrid, priorPct, studentE1rm, tableFor } from "./rpe-table";
import type { Database } from "./types";

describe("個人 RPE 表", () => {
  it("預設表：1 下 @10 = 100%，5 下 @10 = 起點設定", () => {
    const g = defaultGrid(0.86);
    expect(g[0][8]).toBe(1);
    expect(g[4][8]).toBeCloseTo(0.86, 3);
    expect(priorPct(0.86, 5)).toBeCloseTo(0.86, 5);
  });

  it("monotoneGrid 修掉不合理的格子", () => {
    const g = defaultGrid(0.86);
    g[3][6] = 0.99; // 4 下 @9 打成比 1 下 @9 還高
    const m = monotoneGrid(g);
    expect(m[3][6]).toBeLessThan(m[2][6]);
    expect(m[3][6]).toBeLessThan(m[3][7]);
  });

  it("normalizeGrid 擋掉格式不對或數字離譜的表", () => {
    expect(normalizeGrid(null)).toBeNull();
    expect(normalizeGrid([[1]])).toBeNull();
    const bad = defaultGrid(0.86); bad[2][2] = 1.5;
    expect(normalizeGrid(bad)).toBeNull();
    expect(normalizeGrid(defaultGrid(0.86))).toEqual(defaultGrid(0.86));
  });

  it("gridPct 半級之間內插", () => {
    const g = defaultGrid(0.86);
    expect(gridPct(g, 3, 8)).toBe(g[2][4]);
    const mid = gridPct(g, 3.5, 8)!;
    expect(mid).toBeLessThan(g[2][4]);
    expect(mid).toBeGreaterThan(g[3][4]);
    expect(gridPct(g, 11, 8)).toBeNull();
    expect(gridPct(g, 3, 5)).toBeNull();
  });

  it("e1RM 和建議重量互相對得上，重量取到級距", () => {
    const g = defaultGrid(0.86);
    const one = e1rmByTable(g, 150, 5, 8)!;
    expect(loadByTable(g, one, 5, 8, 0.5)).toBeCloseTo(150, 0);
    expect(loadByTable(g, 200, 5, 8, 5)! % 5).toBe(0);
  });

  it("教練存的表格式壞了就退回預設表", () => {
    const t = tableFor({ rpeTables: { squat: { grid: [[2]], updatedAt: "x" } } }, "squat");
    expect(t.source).toBe("default");
  });

  it("studentE1rm：三大項用個人表，表格範圍外退回通用公式", () => {
    const db = { students: [{ id: "s", rpeTables: { bench: { grid: defaultGrid(0.9), updatedAt: "x" } } }], exercises: [] } as unknown as Database;
    const e = studentE1rm(db, "s");
    const personal = e.byLift("bench", 100, 5, 10)!;
    expect(personal).toBeCloseTo(100 / 0.9, 0);
    expect(e.byLift("bench", 100, 12, 8)).not.toBeNull(); // 12 下不在表裡，用通用公式
  });
});
