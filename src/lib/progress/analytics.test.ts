import { describe, expect, it } from "vitest";
import {
  assessSteadyState,
  estimateE1rm,
  flattenSets,
  mainLiftOf,
  phaseScores,
  weeklyBestE1rm,
  weeklyVolume,
  type FlatSet,
} from "@/lib/progress/analytics";
import { buildProgress } from "@/lib/progress/payload";
import { createSeed } from "@/lib/seed";

function set(partial: Partial<FlatSet>): FlatSet {
  return {
    date: "2026-11-02",
    dayId: "d1",
    phase: "base_strength",
    weekNo: 1,
    blockName: "B",
    exercise: "背蹲",
    lift: "squat",
    loadKg: 100,
    reps: 5,
    rpe: 8,
    isWorkingSet: true,
    ...partial,
  };
}

describe("estimateE1rm", () => {
  it("uses the lift family formulas", () => {
    expect(estimateE1rm(225, 5, 8, "深蹲")).toBe(264.4);
    expect(estimateE1rm(167.5, 1, 9, "臥推")).toBe(178.7);
    // Wathan 未四捨五入是 291.456，小數一位進位後是 291.5。
    expect(estimateE1rm(250, 3, 8, "相撲硬舉")).toBe(291.5);
  });
  it("uses Epley when the lift is unspecified or not a main lift", () => {
    expect(estimateE1rm(100, 5, 8)).toBe(123.3);
    expect(estimateE1rm(100, 5)).toBe(116.7);
    expect(estimateE1rm(200, 1, 10)).toBe(200);
  });
  it("rejects bad input", () => {
    expect(estimateE1rm(0, 5, 8)).toBeNull();
    expect(estimateE1rm(100, 15, 8)).toBeNull();
  });
  it("maps families and leaves romanian deadlift out", () => {
    expect(mainLiftOf("背蹲")).toBe("squat");
    expect(mainLiftOf("暫停蹲")).toBe("squat");
    expect(mainLiftOf("槓鈴臥推")).toBe("bench");
    expect(mainLiftOf("窄推")).toBe("bench");
    expect(mainLiftOf("硬舉")).toBe("deadlift");
    expect(mainLiftOf("暫停拉")).toBe("deadlift");
    expect(mainLiftOf("羅馬尼亞硬舉")).toBeNull();
  });
});

describe("weeklyVolume", () => {
  it("groups working sets by ISO week", () => {
    const rows = weeklyVolume([
      set({ date: "2026-11-02", dayId: "a" }), // Mon
      set({ date: "2026-11-08", dayId: "b", rpe: 6 }), // Sun same week
      set({ date: "2026-11-09", dayId: "c" }), // next Mon
      set({ date: "2026-11-09", dayId: "c", isWorkingSet: false }),
    ]);
    expect(rows).toEqual([
      { weekStart: "2026-11-02", tonnageKg: 1000, workingSets: 2, hardSets: 1, sessions: 2 },
      { weekStart: "2026-11-09", tonnageKg: 500, workingSets: 1, hardSets: 1, sessions: 1 },
    ]);
  });
});

describe("assessSteadyState", () => {
  const weeks = (values: number[]) =>
    values.map((v, i) => ({ weekStart: `2026-10-${String(i + 1).padStart(2, "0")}`, squat: v, bench: 90, deadlift: 170 - i * 3 }));

  it("flags rising PR and dipping lift", () => {
    const result = assessSteadyState({
      weekly: weeks([130, 131, 133, 135]),
      baselines: [{ id: "x", studentId: "s", lift: "squat", kg: 125, date: "2026-09-01", source: "t" }],
      phase: "base_strength",
      weekInPhase: 4,
    });
    const squat = result.lifts.find((l) => l.lift === "squat")!;
    expect(squat.trend).toBe("rising");
    expect(squat.isPr).toBe(true);
    expect(result.lifts.find((l) => l.lift === "bench")!.trend).toBe("flat");
    expect(result.lifts.find((l) => l.lift === "deadlift")!.trend).toBe("dipping");
    expect(result.status).toContain("硬舉");
    expect(result.weeksLeft).toBe(8);
  });

  it("reports PR status when nothing dips", () => {
    const result = assessSteadyState({
      weekly: weeks([130, 131, 133, 135]).map((w) => ({ ...w, deadlift: 170 })),
      baselines: [],
      phase: "base_strength",
      weekInPhase: 2,
    });
    expect(result.status).toBe("穩態中 · 蹲舉仍在破 PR");
  });

  it("handles no data", () => {
    const result = assessSteadyState({ weekly: [], baselines: [], phase: "base_strength", weekInPhase: 1 });
    expect(result.status).toContain("紀錄還不夠");
  });
});

describe("blank seed", () => {
  const db = createSeed(new Date("2026-11-05T02:00:00Z"));
  it("has 2 empty students and 1 coach", () => {
    expect(db.students.map((s) => s.id)).toEqual(["stu-zhongzhe", "stu-guanlin"]);
    expect(db.users.filter((u) => u.role === "student").map((u) => u.email)).toEqual(["student@demo.local", "guanlin@demo.local"]);
    expect(db.users.filter((u) => u.role === "coach")).toHaveLength(1);
    expect(db.students.every((s) => !s.profile)).toBe(true);
    for (const k of ["days", "prescriptions", "setLogs", "readiness", "baselines", "decisions", "notifications"] as const) {
      expect(db[k]).toHaveLength(0);
    }
    expect(buildProgress(db, "stu-zhongzhe")).toBeTruthy();
  });
});

describe.skip("seeded history（仲哲試算表）", () => {
  const db = createSeed(new Date("2026-11-05T02:00:00Z"));
  it("keeps today's day first", () => {
    expect(db.days[0].id).toBe("day-zz-today");
    expect(db.days[0].blockName).not.toContain("REALM BREAKER");
  });
  it("produces multi-week progress from sheet", () => {
    const sets = flattenSets(db, "stu-zhongzhe");
    expect(weeklyVolume(sets).length).toBeGreaterThanOrEqual(12);
    const e1 = weeklyBestE1rm(sets);
    expect(e1.length).toBeGreaterThan(4);
    expect(e1.some((w) => (w.squat ?? 0) > 150 || (w.deadlift ?? 0) > 150 || (w.bench ?? 0) > 100)).toBe(true);
    const phases = phaseScores(sets).map((p) => p.phase);
    expect(phases).toContain("high_volume");
    expect(phases).toContain("base_strength");
    const payload = buildProgress(db, "stu-zhongzhe");
    expect(payload.baselines.lifts.length).toBeGreaterThanOrEqual(1);
    expect(payload.student.historyNote).toContain("推估");
  });
});
