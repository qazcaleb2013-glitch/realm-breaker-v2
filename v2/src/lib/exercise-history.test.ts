import { describe, expect, it } from "vitest";
import { exerciseHistory } from "./exercise-history";
import type { Database } from "./types";

function seed() {
  const db: Database = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] };
  const day = (id: string, date: string) => db.days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false });
  const rx = (id: string, dayId: string, exercise: string) =>
    db.prescriptions.push({ id, dayId, studentId: "s", order: 0, exercise, isMain: false, sets: 3, reps: 8, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
  let n = 0;
  const set = (rxId: string, kg: number, extra: Record<string, unknown> = {}) =>
    db.sets.push({ id: `x${n++}`, prescriptionId: rxId, studentId: "s", setNo: n, isWorking: true, loadKg: kg, reps: 8, rpe: 8, note: "", at: `t${n}`, ...extra } as never);
  day("old", "2026-11-18"); day("a", "2026-11-23"); day("b", "2026-11-26"); day("now", "2026-12-02");
  rx("o", "old", "深蹲"); rx("o2", "old", "引體"); rx("r1", "a", "深蹲"); rx("r2", "b", "深蹲"); rx("r3", "now", "深蹲");
  set("o", 90); set("o2", 5); set("r1", 100); set("r1", 60, { isWorking: false }); set("r2", 110); set("r2", 40, { substitute: "腿推" }); set("r3", 120);
  return db;
}

describe("exerciseHistory", () => {
  it("上週做過的每一天都列出，本週的組不算", () => {
    const h = exerciseHistory(seed(), "s", "深蹲", "2026-12-02");
    expect(h.kind).toBe("last-week");
    expect(h.sessions.map((x) => x.date)).toEqual(["2026-11-23", "2026-11-26"]);
    expect(h.sessions[0].sets.map((x) => [x.loadKg, x.isWorking])).toEqual([[100, true], [60, false]]);
    expect(h.sessions[1].sets.map((x) => x.loadKg)).toEqual([110]);
  });
  it("上週沒做就給最近一次", () => {
    const h = exerciseHistory(seed(), "s", "引體", "2026-12-02");
    expect(h.kind).toBe("earlier");
    expect(h.sessions.map((x) => x.date)).toEqual(["2026-11-18"]);
  });
  it("替代動作的組算在替代動作底下；沒做過是 none；別的學員看不到", () => {
    expect(exerciseHistory(seed(), "s", "腿推", "2026-12-02").sessions[0].sets.map((x) => x.loadKg)).toEqual([40]);
    expect(exerciseHistory(seed(), "s", "硬舉", "2026-12-02")).toEqual({ kind: "none", sessions: [] });
    expect(exerciseHistory(seed(), "other", "深蹲", "2026-12-02").kind).toBe("none");
  });
});
