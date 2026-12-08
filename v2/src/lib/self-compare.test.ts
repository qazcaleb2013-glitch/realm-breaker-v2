import { describe, expect, it } from "vitest";
import { levelAt, selfCompare } from "@/lib/self-compare";
import type { WeekPoint } from "@/lib/analytics";
import type { Database } from "@/lib/types";

const wp = (week: string, squat: number | null, bench: number | null = 100, deadlift: number | null = 200, workingSets = 10): WeekPoint =>
  ({ week, label: "", squat, bench, deadlift, tonnageKg: 0, workingSets });

describe("levelAt", () => {
  it("取該週往前 4 週內的最高值", () => {
    const weeks = [wp("2026-01-05", 150), wp("2026-01-12", 160), wp("2026-01-19", 155), wp("2026-03-02", 170)];
    expect(levelAt(weeks, "squat", "2026-01-26")).toBe(160);
    expect(levelAt(weeks, "squat", "2026-02-23")).toBeNull();
  });
});

function db(): Database {
  const days = [] as Database["days"], prescriptions = [] as Database["prescriptions"], sets = [] as Database["sets"];
  // 13 週前到本週，每週一堂深蹲／臥推／硬舉，重量每週 +1
  for (let i = 0; i <= 13; i++) {
    const date = new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10);
    days.push({ id: `d${i}`, studentId: "s", date, title: "", weekNo: 1, isD2: false, completedAt: `${date}T10:00:00Z` });
    (["深蹲", "臥推", "硬舉"] as const).forEach((ex, j) => {
      prescriptions.push({ id: `p${i}${j}`, dayId: `d${i}`, studentId: "s", order: j, exercise: ex, isMain: true, sets: 1, reps: 1, targetRpe: 10, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" });
      sets.push({ id: `x${i}${j}`, prescriptionId: `p${i}${j}`, studentId: "s", setNo: 1, isWorking: true, loadKg: 100 * (j + 1) + i, reps: 1, rpe: 10, note: "", at: `${date}T10:00:00Z` });
    });
  }
  return { users: [], coaches: [], students: [], days, prescriptions, sets, adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
    prs: [{ id: "a", studentId: "s", setId: "x", exercise: "深蹲", reps: 1, kg: 113, prevKg: 112, at: "2026-12-07T10:00:00Z" }] } as unknown as Database;
}

describe("selfCompare", () => {
  it("算出現在與 1／3 個月前的水準、連續週數", () => {
    const r = selfCompare(db(), "s", "2026-12-08");
    const b = r.rows.find((x) => x.key === "bench")!;
    expect(b.now).toBe(213);
    expect(b.ago.m1).toBe(209);
    expect(b.ago.m3).toBe(200);
    expect(b.ago.m12).toBeNull();
    const sq = r.rows.find((x) => x.key === "squat")!.now as number;
    expect(r.rows.find((x) => x.key === "total")!.now).toBeCloseTo(sq + 213 + 313, 1);
    expect(r.streakWeeks).toBe(14);
    expect(r.prs30).toBe(1);
    expect(r.sessions30).toBeGreaterThanOrEqual(4);
  });
});
