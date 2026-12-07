import { describe, expect, it } from "vitest";
import { studentRecords } from "./records";
import type { Database } from "./types";

function mk(rows: { ex: string; kg: number; reps: number; at?: string; working?: boolean; main?: boolean; test?: boolean }[]): Database {
  const db = { users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] } as unknown as Database;
  rows.forEach((r, i) => {
    db.prescriptions.push({ id: `p${i}`, dayId: "d", exercise: r.ex, isMain: r.main ?? false } as never);
    db.sets.push({ id: `s${i}`, studentId: "s", prescriptionId: `p${i}`, isWorking: r.working ?? true, isTest: r.test ?? true, loadKg: r.kg, reps: r.reps, at: r.at ?? "2026-11-30T10:00:00Z" } as never);
  });
  return db;
}

describe("PR 與 RM 紀錄", () => {
  it("替代動作的組不計入原動作的 PR", () => {
    const db = mk([{ ex: "低槓深蹲", kg: 200, reps: 1 }, { ex: "低槓深蹲", kg: 100, reps: 1 }]);
    (db.sets[0] as { substitute?: string }).substitute = "啞鈴深蹲";
    expect(studentRecords(db, "s")[0].rms[1]).toMatchObject({ kg: 100 });
  });
  it("次數 ≥ n 的最重一組算 n RM；熱身不算", () => {
    const r = studentRecords(mk([
      { ex: "低槓深蹲", kg: 140, reps: 1 }, { ex: "低槓深蹲", kg: 120, reps: 5 }, { ex: "低槓深蹲", kg: 125, reps: 3, at: "2026-12-02T10:00:00Z" },
      { ex: "低槓深蹲", kg: 200, reps: 1, working: false },
    ]), "s")[0];
    expect(r.rms[1]).toMatchObject({ kg: 140, source: "auto" });
    expect(r.rms[3]).toMatchObject({ kg: 125, date: "2026-12-02" }); // 125×3 比 120×5 重
    expect(r.rms[5]).toMatchObject({ kg: 120 });
    expect(r.rms[8]).toBeNull();
  });
  it("1～10RM 每一格都有統計（6 下的重量也算 4、5、6RM）", () => {
    const r = studentRecords(mk([{ ex: "低槓深蹲", kg: 110, reps: 6 }]), "s")[0];
    expect(Object.keys(r.rms)).toHaveLength(10);
    expect(r.rms[6]?.kg).toBe(110);
    expect(r.rms[4]?.kg).toBe(110);
    expect(r.rms[7]).toBeNull();
    expect(r.rms[5]?.kg).toBe(110);
    expect(r.rms[3]?.kg).toBe(110);
    expect(r.rms[8]).toBeNull();
  });
  it("RDL、直腿各自獨立；動作庫外的輔助項不納入", () => {
    const names = studentRecords(mk([{ ex: "RDL", kg: 100, reps: 8 }, { ex: "直腿硬舉", kg: 90, reps: 8 }, { ex: "啞鈴彎舉", kg: 20, reps: 10 }]), "s").map((x) => x.exercise);
    expect(names.sort()).toEqual(["RDL", "直腿硬舉"].sort());
  });
  it("手動紀錄覆蓋自動值，並保留自動值對照", () => {
    const db = mk([{ ex: "低槓深蹲", kg: 200, reps: 1 }]);
    db.repRecords = [{ id: "r1", studentId: "s", exercise: "低槓深蹲", reps: 1, kg: 150, date: "2026-11-01", note: "", updatedBy: "student", updatedAt: "" }];
    expect(studentRecords(db, "s")[0].rms[1]).toMatchObject({ kg: 150, source: "manual", recordId: "r1", autoKg: 200 });
  });
  it("只有手動紀錄的動作也會出現", () => {
    const db = mk([]);
    db.repRecords = [{ id: "r1", studentId: "s", exercise: "比賽臥推", reps: 3, kg: 100, date: "2026-11-01", note: "", updatedBy: "coach", updatedAt: "" }];
    expect(studentRecords(db, "s")[0]).toMatchObject({ exercise: "比賽臥推" });
  });
});

describe("只計測試組", () => {
  it("沒勾測試組的訓練組不計入最佳紀錄", () => {
    const db = mk([{ ex: "低槓深蹲", kg: 200, reps: 1, test: false }, { ex: "低槓深蹲", kg: 150, reps: 1, test: true }]);
    expect(studentRecords(db, "s")[0].rms[1]).toMatchObject({ kg: 150 });
  });
  it("只有訓練組（沒有測試組）時，該動作沒有自動紀錄", () => {
    expect(studentRecords(mk([{ ex: "低槓深蹲", kg: 200, reps: 3, test: false }]), "s")).toEqual([]);
  });
});
