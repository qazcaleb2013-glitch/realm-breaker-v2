import { describe, expect, it } from "vitest";
import { BREATH_HTML, BREATH_TOC } from "../content/breathing-guide";
import { GUIDE_HTML, GUIDE_TOC } from "../content/technique-guide";
import { TECHNIQUE, techLiftFor, techOf } from "./technique";

describe("technique", () => {
  it("動作名稱對應", () => {
    expect(techLiftFor("高槓深蹲")).toBe("high-bar");
    expect(techLiftFor("低槓深蹲")).toBe("low-bar");
    expect(techLiftFor("背蹲")).toBe("high-bar");
    expect(techLiftFor("硬舉")).toBe("deadlift");
    expect(techLiftFor("槓鈴臥推")).toBe("bench");
    expect(techLiftFor("羅馬尼亞硬舉")).toBeNull();
    expect(techLiftFor("啞鈴臥推")).toBeNull();
    expect(techLiftFor("前蹲")).toBeNull();
    expect(techLiftFor("划船")).toBeNull();
    expect(techLiftFor("")).toBeNull();
  });
  it("每個動作都有步驟、口令與細節", () => {
    expect(TECHNIQUE.map((t) => t.id)).toEqual(["high-bar", "low-bar", "deadlift", "bench"]);
    for (const t of TECHNIQUE) {
      expect(t.steps.length).toBeGreaterThanOrEqual(4);
      for (const s of t.steps) { expect(s.cue.length).toBeGreaterThan(3); expect(s.points.length).toBeGreaterThan(0); }
    }
    expect(techOf("bench").steps[0].title).toBe("握法四步");
  });
  it("教材原文完整、章節可跳", () => {
    expect(GUIDE_TOC).toHaveLength(9);
    for (const t of GUIDE_TOC) expect(GUIDE_HTML).toContain(`id="${t.id}"`);
    expect(GUIDE_HTML).toContain("提、擰、挺");
    expect(GUIDE_HTML).toContain("握法四步");
    expect(GUIDE_HTML).not.toContain("<h1>");
  });
  it("呼吸建設教材完整、章節可跳", () => {
    expect(BREATH_TOC).toHaveLength(9);
    for (const t of BREATH_TOC) expect(BREATH_HTML).toContain(`id="${t.id}"`);
    expect(BREATH_HTML).toContain("筒狀支撐");
    expect(BREATH_HTML).toContain("咳嗽");
    expect(BREATH_HTML).toContain("細、慢、勻、長");
    expect(BREATH_HTML).not.toContain("<h1>");
  });
});
