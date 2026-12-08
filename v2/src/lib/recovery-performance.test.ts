import { describe, expect, it } from "vitest";
import { describeFactor, recoveryPerformance } from "@/lib/recovery-performance";
import { addDays } from "@/lib/dates";
import type { Database } from "@/lib/types";

/** 20 個訓練日；睡不好的日子（每 3 天一次）同重量 RPE 高 1。 */
function db(): Database {
  const days = [] as Database["days"], prescriptions = [] as Database["prescriptions"], sets = [] as Database["sets"], readiness = [] as Database["readiness"];
  for (let i = 0; i < 20; i++) {
    const date = addDays("2026-10-01", i * 2);
    const poor = i % 3 === 0;
    days.push({ id: `d${i}`, studentId: "s", date, title: "", weekNo: 1, isD2: false });
    prescriptions.push({ id: `p${i}`, dayId: `d${i}`, studentId: "s", order: 0, exercise: "臥推", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" });
    for (let k = 0; k < 3; k++) sets.push({ id: `x${i}${k}`, prescriptionId: `p${i}`, studentId: "s", setNo: k + 1, isWorking: true, loadKg: 100, reps: 5, rpe: poor ? 9 : 8, note: "", at: `${date}T10:00:00Z` });
    readiness.push({ id: `r${i}`, studentId: "s", date, sleepHours: poor ? 5.5 : 8, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: null, soreness: null, stress: null, mood: null });
  }
  return { users: [], coaches: [], students: [], days, prescriptions, sets, adjustments: [], readiness, threads: [], cycles: [], videos: [] } as unknown as Database;
}

describe("recoveryPerformance", () => {
  it("睡不好的日子 RPE 高 1、估計 1RM 較低", () => {
    const r = recoveryPerformance(db(), "s");
    expect(r.pairedDays).toBe(20);
    const sleep = r.factors.find((f) => f.key === "sleep")!;
    expect(sleep.badDays).toBe(7);
    expect(sleep.goodDays).toBe(13);
    expect(sleep.rpeDiff).toBe(1);
    expect(sleep.perfDiff!).toBeLessThan(0);
    expect(describeFactor(sleep)).toContain("RPE 平均高 1.0");
    // 沒填壓力：樣本不足
    expect(r.factors.find((f) => f.key === "stress")!.rpeDiff).toBeNull();
  });
});
