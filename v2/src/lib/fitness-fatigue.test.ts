import { describe, expect, it } from "vitest";
import { dailyLoads, fitnessFatigue } from "@/lib/fitness-fatigue";
import { addDays } from "@/lib/dates";
import type { Database } from "@/lib/types";

function db(withMeet: boolean): Database {
  const days = [] as Database["days"], prescriptions = [] as Database["prescriptions"], sets = [] as Database["sets"];
  // 近 12 週，每週一、三、五各一堂
  for (let i = 0; i < 84; i++) {
    const date = addDays("2026-09-14", i);
    if (![0, 2, 4].includes(i % 7)) continue;
    days.push({ id: `d${i}`, studentId: "s", date, title: "", weekNo: 1, isD2: false, sessionRpe: i % 2 ? 8 : null, sessionMinutes: i % 2 ? 60 : null });
    prescriptions.push({ id: `p${i}`, dayId: `d${i}`, studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: 5, reps: 5, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" });
    for (let k = 0; k < 20; k++) sets.push({ id: `x${i}-${k}`, prescriptionId: `p${i}`, studentId: "s", setNo: k + 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: `${date}T10:00:00Z` });
  }
  return { users: [], coaches: [], students: [], days, prescriptions, sets, adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
    competitions: withMeet ? [{ id: "c", studentId: "s", name: "全國賽", date: "2027-01-10", weightClass: "", note: "", createdBy: "student", updatedAt: "" }] : [] } as unknown as Database;
}

describe("dailyLoads", () => {
  it("有填整堂 RPE×分鐘就用它，沒有就用正式組估", () => {
    const { loads, estimated } = dailyLoads(db(false), "s");
    // i=1 不是訓練日；i=0（週一，偶數，沒填）→ 20 組 × 3 分 × RPE 8 = 480，標為估計
    expect(loads.get("2026-09-14")).toBe(480);
    expect(estimated.has("2026-09-14")).toBe(true);
    // i=7（下週一，奇數，有填 8×60）
    expect(loads.get("2026-09-21")).toBe(480);
    expect(estimated.has("2026-09-21")).toBe(false);
  });
});

describe("fitnessFatigue", () => {
  it("沒有比賽：只有歷史曲線", () => {
    const r = fitnessFatigue(db(false), "s", "2026-12-06");
    expect(r.meet).toBeNull();
    expect(r.points.every((p) => !p.projected)).toBe(true);
    expect(r.points.at(-1)!.fitness).toBeGreaterThan(0);
  });
  it("有比賽：模擬減量，建議 1–3 週，且減量比不減量狀態好", () => {
    const r = fitnessFatigue(db(true), "s", "2026-12-06");
    expect(r.meet).not.toBeNull();
    const m = r.meet!;
    expect(m.daysLeft).toBe(35);
    expect(m.bestWeeks).toBeGreaterThanOrEqual(1);
    expect(m.bestWeeks).toBeLessThanOrEqual(3);
    const none = m.options.find((o) => o.weeks === 0)!.formAtMeet;
    const best = m.options.find((o) => o.weeks === m.bestWeeks)!.formAtMeet;
    expect(best).toBeGreaterThan(none);
    expect(r.points.at(-1)!.date).toBe("2027-01-10");
    expect(r.points.at(-1)!.projected).toBe(true);
  });
});
