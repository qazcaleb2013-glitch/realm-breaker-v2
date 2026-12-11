import { describe, expect, it } from "vitest";
import { buildWeekDraft } from "@/lib/week-draft";
import type { Cycle, Database, Day, Prescription, SetLog, Student } from "@/lib/types";

let n = 0;
const id = () => `i${n++}`;
const TODAY = "2026-12-09"; // 週三
const TARGET = "2026-12-14"; // 要排的那週（週一）

function fixture(opts: { setsByWeek?: number[]; development?: Student["development"]; withTarget?: boolean; cycleStart?: string; rpe?: number } = {}): Database {
  const weeks = opts.setsByWeek ?? [3, 4, 5];
  const student = { id: "s", coachId: "c", name: "測試", active: true, coachNote: "", development: opts.development } as Student;
  const cycle = { id: "cy", studentId: "s", name: "週期", startWeek: opts.cycleStart ?? "2026-11-16", weeks: 8 } as Cycle;
  const days: Day[] = [], rxs: Prescription[] = [], sets: SetLog[] = [];
  const lastMonday = (i: number) => { const d = new Date(Date.parse("2026-12-07T00:00:00Z") - (weeks.length - 1 - i) * 7 * 86400000); return d.toISOString().slice(0, 10); };
  weeks.forEach((count, i) => {
    const date = lastMonday(i);
    const day = { id: id(), studentId: "s", date, title: "D1", weekNo: i + 1, isD2: false } as Day;
    const rx = { id: id(), dayId: day.id, studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: count, reps: 5, targetRpe: 7.5, loadMinKg: 98.75, loadMaxKg: 100, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "", effort: "rpe", scheme: "straight" } as Prescription;
    days.push(day); rxs.push(rx);
    for (let k = 0; k < count; k++) sets.push({ id: id(), prescriptionId: rx.id, studentId: "s", setNo: k + 1, isWorking: true, loadKg: 100, reps: 5, rpe: opts.rpe ?? 7.5, rpeSource: "picked", note: "", at: date } as SetLog);
  });
  if (opts.withTarget) days.push({ id: id(), studentId: "s", date: TARGET, title: "已排", weekNo: 5, isD2: false } as Day);
  return { users: [], coaches: [], students: [student], days, prescriptions: rxs, sets, adjustments: [], readiness: [], threads: [], cycles: [cycle], videos: [] };
}

describe("buildWeekDraft eligibility", () => {
  it("refuses when the week is outside every cycle, is week 1, already has a plan, or has no source", () => {
    const r1 = buildWeekDraft(fixture({ cycleStart: "2026-12-21" }), "s", TARGET, TODAY);
    expect(r1.ok).toBe(false);
    const r2 = buildWeekDraft(fixture({ cycleStart: TARGET }), "s", TARGET, TODAY);
    expect(!r2.ok && r2.reason).toContain("第 1 週");
    const r3 = buildWeekDraft(fixture({ withTarget: true }), "s", TARGET, TODAY);
    expect(!r3.ok && r3.status).toBe(409);
    const db = fixture(); db.days = []; db.prescriptions = []; db.sets = [];
    const r4 = buildWeekDraft(db, "s", TARGET, TODAY);
    expect(!r4.ok && r4.reason).toContain("沒有課表");
  });
});

describe("buildWeekDraft changes", () => {
  it("copies last week forward and makes at most one change per lift", () => {
    const r = buildWeekDraft(fixture(), "s", TARGET, TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.days).toHaveLength(1);
    expect(r.draft.days[0].date).toBe("2026-12-14");
    const squat = r.draft.changes.filter((c) => c.lift === "squat");
    expect(squat.length + r.draft.kept.filter((k) => k.lift === "squat").length).toBe(1);
  });

  it("volume mode expands sets only; skipped changes leave the copy untouched", () => {
    const r = buildWeekDraft(fixture({ setsByWeek: [3, 4, 5] }), "s", TARGET, TODAY);
    if (!r.ok) throw new Error(r.reason);
    const ch = r.draft.changes.find((c) => c.id === "squat:sets");
    expect(ch).toBeDefined();
    const it = r.draft.days[0].items[0];
    expect(it.loadMaxKg).toBe(100);
    expect(it.volumeMode).toBe("capacity");
    expect(it.sets).toBe(5);
    const skipped = buildWeekDraft(fixture({ setsByWeek: [3, 4, 5] }), "s", TARGET, TODAY, ["squat:sets"]);
    if (!skipped.ok) throw new Error(skipped.reason);
    expect(skipped.draft.days[0].items[0].volumeMode).toBe("anchored");
    expect(skipped.draft.days[0].items[0].sets).toBe(5);
  });

  it("bridge block: copy only, no changes", () => {
    const dev = { round: 1, gaps: [], primaryGap: null, cue: {}, note: "", updatedAt: "", blocks: [{ id: "b", kind: 1 as const, startWeek: "2026-12-07", plannedWeeks: 6, goal: "", mainLifts: "", criteria: "", done: false }] };
    const r = buildWeekDraft(fixture({ development: dev }), "s", TARGET, TODAY);
    if (!r.ok) throw new Error(r.reason);
    expect(r.draft.changes).toEqual([]);
    expect(r.draft.warnings[0]).toContain("橋接");
  });

  it("unstable RPE reports hold back the change", () => {
    const db = fixture({ setsByWeek: [3, 4, 5], rpe: 9.5 });
    const r = buildWeekDraft(db, "s", TARGET, TODAY);
    if (!r.ok) throw new Error(r.reason);
    expect(r.draft.changes.find((c) => c.lift === "squat")).toBeUndefined();
  });

  it("low sleep adds a warning", () => {
    const db = fixture();
    db.readiness = [{ id: "r1", studentId: "s", date: "2026-12-08", sleepHours: 4.5 }, { id: "r2", studentId: "s", date: "2026-12-09", sleepHours: 5 }] as Database["readiness"];
    const r = buildWeekDraft(db, "s", TARGET, TODAY);
    if (!r.ok) throw new Error(r.reason);
    expect(r.draft.warnings.some((w) => w.includes("睡"))).toBe(true);
  });
});
