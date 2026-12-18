import { describe, expect, it } from "vitest";
import { lastWeekStats } from "./last-week-stats";
import type { Database, SetLog } from "./types";

const db = (): Database => ({
  users: [], coaches: [], students: [{ id: "s", coachId: "c", name: "維軒", active: true, coachNote: "" }],
  days: [
    { id: "a", studentId: "s", date: "2026-12-07", title: "", weekNo: 1, isD2: false },
    { id: "b", studentId: "s", date: "2026-12-10", title: "", weekNo: 1, isD2: false },
    { id: "old", studentId: "s", date: "2026-11-30", title: "", weekNo: 1, isD2: false },
    { id: "now", studentId: "s", date: "2026-12-14", title: "", weekNo: 2, isD2: false },
  ],
  prescriptions: ["a", "b", "old", "now"].map((dayId) => ({
    id: `rx-${dayId}`, dayId, studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: 3, reps: 5,
    targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored" as const, maxExtraSets: 0, note: "",
  })),
  sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
});

const set = (rx: string, n: number, kg: number, reps: number, extra: Partial<SetLog> = {}): SetLog => ({
  id: `${rx}-${n}`, prescriptionId: rx, studentId: "s", setNo: n, isWorking: true, loadKg: kg, reps, rpe: 8, note: "", at: "", ...extra,
});

describe("lastWeekStats", () => {
  it("只算上一週的正式組：平均重量與最重的一組", () => {
    const d = db();
    d.sets.push(
      set("rx-a", 1, 150, 3, { rpe: 8.5 }), set("rx-a", 2, 135, 5), set("rx-b", 1, 140, 5),
      set("rx-a", 0, 100, 5, { isWorking: false }),       // 熱身不算
      set("rx-b", 2, 200, 1, { substitute: "腿推" }),      // 替代動作不算
      set("rx-old", 1, 300, 1), set("rx-now", 1, 300, 1), // 別週不算
    );
    const s = lastWeekStats(d, "s", "2026-12-14").get("深蹲")!;
    expect(s.weekStart).toBe("2026-12-07");
    expect(s.sets).toBe(3);
    expect(s.avgKg).toBe(141.7);
    expect(s.top).toEqual({ kg: 150, reps: 3, rpe: 8.5 });
  });

  it("同重量取次數多的那組；上週沒紀錄就沒有", () => {
    const d = db();
    d.sets.push(set("rx-a", 1, 140, 3), set("rx-b", 1, 140, 5));
    expect(lastWeekStats(d, "s", "2026-12-14").get("深蹲")!.top.reps).toBe(5);
    expect(lastWeekStats(d, "s", "2026-12-21").has("深蹲")).toBe(false);
  });
});
