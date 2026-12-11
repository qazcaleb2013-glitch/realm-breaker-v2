import { describe, expect, it } from "vitest";
import { coachOverview } from "./overview";
import type { Database } from "./types";

function mk(): Database {
  const db = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [], competitions: [] } as unknown as Database;
  db.students.push({ id: "a", coachId: "c", name: "阿明", active: true } as never, { id: "b", coachId: "c", name: "小華", active: true } as never, { id: "x", coachId: "other", name: "別人", active: true } as never);
  // 阿明：本週排 2 天，第 1 天做完；最近一次記錄在 6 天前之外 → 這裡設在今天
  db.days.push({ id: "a1", studentId: "a", date: "2026-12-07" } as never, { id: "a2", studentId: "a", date: "2026-12-09" } as never);
  db.prescriptions.push({ id: "pa1", dayId: "a1", studentId: "a", exercise: "低槓深蹲", isMain: true, sets: 3, targetRpe: 7, effort: "rpe" } as never, { id: "pa2", dayId: "a2", studentId: "a", exercise: "賽推", sets: 3, targetRpe: 7, effort: "rpe" } as never);
  for (let i = 1; i <= 3; i++) db.sets.push({ id: `s${i}`, studentId: "a", prescriptionId: "pa1", isWorking: true, loadKg: 100, reps: 5, rpe: 8.5, at: "2026-12-07T10:00:00Z" } as never);
  // 小華：有排課但 8 天沒練
  db.days.push({ id: "b1", studentId: "b", date: "2026-12-07" } as never);
  db.prescriptions.push({ id: "pb1", dayId: "b1", studentId: "b", exercise: "低槓深蹲", sets: 3, targetRpe: 7, effort: "rpe" } as never);
  db.sets.push({ id: "sb", studentId: "b", prescriptionId: "pb1", isWorking: true, loadKg: 90, reps: 5, rpe: 7, at: "2026-12-01T10:00:00Z" } as never);
  db.competitions!.push({ id: "k", studentId: "a", name: "全國盃", date: "2027-01-18", weightClass: "", note: "", createdBy: "student", updatedAt: "" });
  return db;
}

describe("教練學員總覽", () => {
  const rows = coachOverview(mk(), "c", "2026-12-09");
  it("只列自己的學員", () => {
    expect(rows.map((r) => r.name).sort()).toEqual(["小華", "阿明"].sort());
  });
  it("本週完成數與 RPE 偏高提醒", () => {
    const a = rows.find((r) => r.id === "a")!;
    expect(a.week).toEqual({ total: 2, done: 1, skipped: 0 });
    expect(a.rpeOver).toBe(1.5);
    expect(a.flags).toContain("RPE 平均比目標高 1.5");
    expect(a.nextCompetition).toMatchObject({ name: "全國盃", days: 40 });
  });
  it("多天沒練（還有沒做完的課）會提醒，且排在前面", () => {
    const b = rows.find((r) => r.id === "b")!;
    expect(b.daysSinceLast).toBe(8);
    expect(b.flags).toContain("8 天沒練");
    expect(rows.every((r, i) => i === 0 || rows[i - 1].flags.length >= r.flags.length)).toBe(true);
  });
  it("三項各自的本週 RPE 比目標（主項、至少 2 組）", () => {
    const db = mk();
    (db.prescriptions.find((p) => p.id === "pa1") as { isMain?: boolean }).isMain = true;
    const a = coachOverview(db, "c", "2026-12-09").find((r) => r.id === "a")!;
    expect(a.liftRpe.squat).toEqual({ over: 1.5, sets: 3 });
    expect(a.liftRpe.bench).toBeNull();
    expect(a.liftRpe.deadlift).toBeNull();
  });
  it("輔助項不算進三項，也不算進整體 RPE 偏差", () => {
    const db = mk();
    (db.prescriptions.find((p) => p.id === "pa1") as { isMain?: boolean }).isMain = false;
    const a = coachOverview(db, "c", "2026-12-09").find((r) => r.id === "a")!;
    expect(a.liftRpe.squat).toBeNull();
    expect(a.rpeOver).toBeNull();
  });
});
