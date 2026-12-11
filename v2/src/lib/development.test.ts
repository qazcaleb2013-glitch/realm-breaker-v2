import { describe, expect, it } from "vitest";
import { buildDevelopment, parsePlan, standardRoute, type DevelopmentPlan } from "@/lib/development";
import type { Database, Day, Prescription, Readiness, SetLog, Student } from "@/lib/types";

let n = 0;
const id = () => `x${n++}`;

function db(plan: DevelopmentPlan | undefined, extra: Partial<Database> = {}): Database {
  const s = { id: "s", coachId: "c", name: "測試", active: true, coachNote: "", development: plan } as Student;
  return {
    users: [], coaches: [], students: [s], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
    ...extra,
  };
}

const plan = (blocks: DevelopmentPlan["blocks"], p: Partial<DevelopmentPlan> = {}): DevelopmentPlan => ({
  round: 1, blocks, gaps: [], primaryGap: null, cue: {}, note: "", updatedAt: "", ...p,
});

/** 某天主項深蹲 n 組 */
function squatDay(date: string, sets: number, rpe: number) {
  const day = { id: id(), studentId: "s", date, title: "", weekNo: 1, isD2: false } as Day;
  const rx = { id: id(), dayId: day.id, studentId: "s", order: 1, exercise: "深蹲", isMain: true, sets, reps: 5, targetRpe: 7 } as Prescription;
  const logs = Array.from({ length: sets }, (_, i) => ({ id: id(), prescriptionId: rx.id, studentId: "s", setNo: i + 1, isWorking: true, loadKg: 100, reps: 5, rpe, note: "", at: date } as SetLog));
  return { day, rx, logs };
}

describe("standardRoute", () => {
  it("lays the five blocks back to back from a Monday", () => {
    const r = standardRoute("2026-12-09", id);
    expect(r.map((b) => b.kind)).toEqual([1, 2, 3, 4, 5]);
    expect(r[0].startWeek).toBe("2026-12-07");
    expect(r[1].startWeek).toBe("2027-01-18"); // 6 週後
  });
});

describe("buildDevelopment", () => {
  it("finds the current block, its week, and flags off-guideline length", () => {
    const blocks = [
      { id: "a", kind: 1 as const, startWeek: "2026-10-05", plannedWeeks: 6, goal: "", mainLifts: "", criteria: "", done: true },
      { id: "b", kind: 2 as const, startWeek: "2026-11-16", plannedWeeks: 5, goal: "", mainLifts: "", criteria: "", done: false },
      { id: "c", kind: 3 as const, startWeek: "2026-12-21", plannedWeeks: 7, goal: "", mainLifts: "", criteria: "", done: false },
    ];
    const v = buildDevelopment(db(plan(blocks)), "s", "2026-12-10");
    expect(v.current?.id).toBe("b");
    expect(v.current?.weekNo).toBe(4);
    expect(v.blocks.map((b) => b.state)).toEqual(["done", "now", "next"]);
    expect(v.current?.hints.some((h) => h.text.includes("2–3 個月"))).toBe(true);
    // 區塊 3 約為區塊 2 的 6–8 成：5 週 → 3–4 週
    expect(v.blocks[2].hints.some((h) => h.text.includes("建議 3–4 週"))).toBe(true);
  });

  it("marks a block past its planned weeks as overdue", () => {
    const blocks = [{ id: "b", kind: 2 as const, startWeek: "2026-09-07", plannedWeeks: 10, goal: "", mainLifts: "", criteria: "", done: false }];
    const v = buildDevelopment(db(plan(blocks)), "s", "2026-12-10");
    expect(v.current?.state).toBe("overdue");
    expect(v.current?.hints[0].text).toContain("已超過預計");
  });

  it("bridge check: half of the previous average, RPE and soreness warnings", () => {
    const before = [squatDay("2026-11-02", 10, 8), squatDay("2026-11-09", 10, 8), squatDay("2026-11-16", 12, 8), squatDay("2026-11-23", 8, 8)];
    const during = [squatDay("2026-12-08", 7, 7)];
    const all = [...before, ...during];
    const sore: Readiness = { id: "r", studentId: "s", date: "2026-12-09", sleepHours: null, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: 4, stress: null, mood: null };
    const blocks = [{ id: "a", kind: 1 as const, startWeek: "2026-11-30", plannedWeeks: 6, goal: "", mainLifts: "", criteria: "", done: false }];
    const v = buildDevelopment(db(plan(blocks), {
      days: all.map((x) => x.day), prescriptions: all.map((x) => x.rx), sets: all.flatMap((x) => x.logs), readiness: [sore],
    }), "s", "2026-12-10");
    expect(v.bridge?.baselineSets).toBe(10);
    expect(v.bridge?.targetSets).toBe(5);
    expect(v.bridge?.thisWeekSets).toBe(7);
    expect(v.bridge?.maxRpe).toBe(7);
    expect(v.bridge?.soreDays).toBe(1);
    const tones = v.bridge!.hints.map((h) => h.tone);
    expect(tones).toContain("bad");
    expect(v.bridge!.hints.some((h) => h.text.includes("超過橋接參考的 5 組"))).toBe(true);
  });

  it("cue and gap hints", () => {
    const v = buildDevelopment(db(plan([], { cue: { squat: "auto", bench: "auto", deadlift: "cognitive" }, gaps: ["speed"], primaryGap: "speed" })), "s", "2026-12-10");
    expect(v.cueHints.some((h) => h.text.startsWith("硬舉還在認知學習"))).toBe(true);
    expect(v.gapHints.some((h) => h.text.includes("技術框架非常穩定"))).toBe(true);
  });

  it("no plan yet", () => {
    const v = buildDevelopment(db(undefined), "s", "2026-12-10");
    expect(v.plan).toBeNull();
    expect(v.blocks).toEqual([]);
    expect(v.current).toBeNull();
  });
});

describe("parsePlan", () => {
  it("cleans input, assigns ids, snaps to Monday, keeps primary gap in gaps", () => {
    const r = parsePlan({ round: 2, blocks: [{ kind: 1, startWeek: "2026-12-10", plannedWeeks: 6, bridgeFailed: true }], gaps: ["volume", "bogus"], primaryGap: "technique", cue: { squat: "cue", bench: "nope" } }, () => "new");
    expect(r.errors).toEqual([]);
    expect(r.value!.blocks[0]).toMatchObject({ id: "new", startWeek: "2026-12-07", bridgeFailed: true });
    expect(r.value!.gaps).toEqual(["volume", "technique"]);
    expect(r.value!.cue).toEqual({ squat: "cue" });
  });
  it("rejects bad blocks", () => {
    const r = parsePlan({ blocks: [{ kind: 9, startWeek: "x", plannedWeeks: 0 }] }, () => "n");
    expect(r.value).toBeUndefined();
    expect(r.errors.length).toBe(3);
  });
});
