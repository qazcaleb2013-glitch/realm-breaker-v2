import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { ageOn, parseProfile, profileSummary } from "@/lib/profile";
import { capacityWindow, recoveryCapacity } from "@/lib/recovery-capacity";
import type { Database } from "@/lib/types";

/** 24 週：每週一、四蹲＋臥推，每週 +1 kg；第 16 週是加量週（組數加倍），之後重量多跳 +4 kg */
function db(): Database {
  const days = [] as Database["days"], prescriptions = [] as Database["prescriptions"], sets = [] as Database["sets"];
  const start = "2026-06-22"; // 週一
  let n = 0;
  for (let w = 0; w < 24; w++) {
    for (const off of [0, 3]) {
      const date = addDays(start, w * 7 + off);
      const id = `d${n++}`;
      days.push({ id, studentId: "s", date, title: "", weekNo: 1, isD2: false, completedAt: `${date}T10:00:00Z` });
      const bump = w > 16 ? 4 : 0;
      const nSets = w === 16 ? 8 : 4;
      (["深蹲", "臥推"] as const).forEach((ex, j) => {
        const pid = `${id}p${j}`;
        prescriptions.push({ id: pid, dayId: id, studentId: "s", order: j, exercise: ex, isMain: true, sets: nSets, reps: 3, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" });
        for (let k = 0; k < nSets; k++) {
          // 週四（隔 3 天）表現略好、週一（隔 4 天）更好：用 RPE 表示
          const rpe = off === 3 ? 8 : 7.5;
          sets.push({ id: `${pid}s${k}`, prescriptionId: pid, studentId: "s", setNo: k + 1, isWorking: true, loadKg: (j ? 80 : 120) + w + bump, reps: 3, rpe, note: "", at: `${date}T10:00:00Z` });
        }
      });
    }
  }
  return { users: [], coaches: [], students: [{ id: "s", name: "測", sex: "F", profile: { birthDate: "2000-03-15", heightCm: 165, bodyweightKg: 60, trainingSinceYear: 2020, updatedAt: "" } }],
    days, prescriptions, sets, adjustments: [], readiness: [], threads: [], cycles: [], videos: [], prs: [] } as unknown as Database;
}

describe("profile", () => {
  it("驗證輸入", () => {
    expect(parseProfile({ birthDate: "2000-03-15", heightCm: "165.3", bodyweightKg: 60.04 }, "2026-12-08").value).toEqual({ birthDate: "2000-03-15", heightCm: 165.5, bodyweightKg: 60, trainingSinceYear: null });
    expect(parseProfile({ heightCm: 50 }, "2026-12-08").errors.length).toBe(1);
    expect(parseProfile({ birthDate: "2024-01-01" }, "2026-12-08").errors.length).toBe(1);
  });
  it("年齡、BMI、缺少的欄位", () => {
    expect(ageOn("2000-12-09", "2026-12-08")).toBe(25);
    expect(ageOn("2000-12-08", "2026-12-08")).toBe(26);
    const p = profileSummary(db(), "s", "2026-12-08");
    expect(p).toMatchObject({ age: 26, bmi: 22, bodyweightSource: "profile", trainingYears: 6, missing: [] });
  });
});

describe("recoveryCapacity", () => {
  const today = "2026-12-06";
  it("四要素都算得出來", () => {
    const w = capacityWindow(db(), "s", today);
    expect(w.gain.per10).not.toBeNull();
    expect(w.gain.per10 as number).toBeGreaterThan(0);
    expect(w.speed.pairs).toBeGreaterThanOrEqual(5);
    expect(w.speed.avgHardSets as number).toBeGreaterThanOrEqual(4);
    expect(w.ceiling.evaluated).toBeGreaterThan(5);
    expect(w.ceiling.ceiling).not.toBeNull();
    expect(w.resilience.events.length).toBe(1);
    expect(w.resilience.level).toBe("strong");
  });
  it("前後兩段 12 週與相對力量", () => {
    const r = recoveryCapacity(db(), "s", today);
    expect(r.before.to < r.now.from).toBe(true);
    expect(r.relStrength).toBeNull(); // 沒有硬舉 → 不算總和
  });
});
