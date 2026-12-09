import { describe, expect, it } from "vitest";
import { trainingLoad } from "./training-load";
import type { Database } from "./types";

describe("trainingLoad", () => {
  it("weekly sum and ratio", () => {
    const d = (date: string, r: number, m: number) => ({ studentId: "s", date, sessionRpe: r, sessionMinutes: m });
    const db = { days: [d("2026-11-23", 7, 60), d("2026-11-30", 7, 60), d("2026-12-07", 8, 75), d("2026-12-08", 7, 60)] } as unknown as Database;
    const t = trainingLoad(db, "s", "2026-12-09");
    expect(t.thisWeek).toBe(1020);
    expect(t.avg4).toBe(420);
    expect(t.ratio).toBe(2.43);
  });
});
