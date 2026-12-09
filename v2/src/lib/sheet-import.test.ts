import { describe, expect, it } from "vitest";
import { parseSheet } from "./sheet-import";

describe("parseSheet", () => {
  it("parses tab rows", () => {
    const r = parseSheet("天\t動作\t組\t次\tRPE\t重量\nD1\t低槓深蹲\t5\t3\t7.5\t140\nD1\t腿推\t3\t12\tRIR2\t\nD2\t臥推\t4\t5\t8\t90-95\nDAY 2\t側平舉\t3\t20\tMRS", "2026-12-07");
    expect(r.errors).toEqual([]);
    expect(r.days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(r.days[0].items[0]).toMatchObject({ isMain: true, loadMinKg: 140, targetRpe: 7.5 });
    expect(r.days[0].items[1]).toMatchObject({ isMain: false, effort: "rir", targetRir: 2 });
    expect(r.days[1].items[0]).toMatchObject({ loadMinKg: 90, loadMaxKg: 95 });
    expect(r.days[1].items[1].effort).toBe("mrs");
  });
  it("reports errors", () => {
    expect(parseSheet("X\t深蹲\t3\t5\t8\t100", "2026-12-07").errors[0]).toMatch("D1");
    expect(parseSheet("D1\t深蹲\t3\t5\t8\tabc", "2026-12-07").errors[0]).toMatch("重量");
  });
});
