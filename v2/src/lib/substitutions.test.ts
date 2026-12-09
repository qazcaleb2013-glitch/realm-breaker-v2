import { describe, expect, it } from "vitest";
import { substitutionLog } from "./substitutions";
import type { Database } from "./types";

function mk(): Database {
  const db = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] } as unknown as Database;
  db.days.push({ id: "d1", studentId: "s", date: "2026-12-07" } as never, { id: "d2", studentId: "s", date: "2026-12-09" } as never);
  db.prescriptions.push({ id: "p1", dayId: "d1", exercise: "低槓深蹲" } as never, { id: "p2", dayId: "d2", exercise: "RDL" } as never);
  const set = (id: string, rx: string, kg: number, extra: object = {}) => db.sets.push({ id, studentId: "s", prescriptionId: rx, isWorking: true, loadKg: kg, reps: 5, ...extra } as never);
  set("a", "p1", 100, { substitute: "啞鈴深蹲" });
  set("b", "p1", 120, { substitute: "啞鈴深蹲" });
  set("c", "p1", 60, { substitute: "啞鈴深蹲", isWorking: false });
  set("d", "p1", 140); // 原動作，不列入
  set("e", "p2", 80, { substitute: "壺鈴硬舉" });
  return db;
}

describe("替代動作紀錄", () => {
  it("依課表動作＋替代動作分組，最近的在前，只列有替代的組", () => {
    const r = substitutionLog(mk(), "s");
    expect(r.map((x) => x.substitute)).toEqual(["壺鈴硬舉", "啞鈴深蹲"]);
    expect(r[1]).toMatchObject({ original: "低槓深蹲", sets: 3, top: { loadKg: 120, reps: 5 } });
  });
  it("別的學員不算", () => {
    expect(substitutionLog(mk(), "other")).toEqual([]);
  });
});
