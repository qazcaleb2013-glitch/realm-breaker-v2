import { describe, expect, it } from "vitest";
import { sameDayLastWeek } from "@/lib/week-response";
import type { Database } from "@/lib/types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

describe("上週同一天：每一天都有完整欄位（空的天也不會缺 planned）", () => {
  it("這週比上週多一天、上週那天沒排動作，都會給 dayNo、planned、items", () => {
    const db = empty();
    const day = (id: string, date: string) => db.days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false });
    day("p1", "2026-12-07"); day("n1", "2026-12-14"); day("n2", "2026-12-16");
    const m = sameDayLastWeek(db, "s", "2026-12-14");
    for (const v of Object.values(m)) {
      expect(typeof v.dayNo).toBe("number");
      expect(Array.isArray(v.planned)).toBe(true);
      expect(typeof v.items).toBe("object");
    }
    expect(m["2026-12-16"].date).toBeNull();
  });
});
