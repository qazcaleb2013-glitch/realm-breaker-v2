import { describe, expect, it } from "vitest";
import { parsePlan } from "@/lib/plan";
import { templateDays } from "@/lib/templates";

describe("templates", () => {
  it("Week 1 範本能通過課表驗證，週一到週五", () => {
    const days = templateDays("realm-w1", "2026-12-07")!;
    expect(days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    const r = parsePlan(JSON.parse(JSON.stringify(days)), "2026-12-07");
    expect(r.errors).toEqual([]);
    expect(r.days[2].items[0]).toMatchObject({ scheme: "topset", sets: 4, topSetReps: 10, backoffPct: 70 });
  });
  it("不認得的範本回 null", () => expect(templateDays("x", "2026-12-07")).toBeNull());
});
