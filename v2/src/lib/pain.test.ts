import { describe, expect, it } from "vitest";
import { parsePain, persistentPains } from "@/lib/pain";
import type { Database, PainReport } from "@/lib/types";

const pain = (date: string, level: number, area: PainReport["area"] = "knee", side: PainReport["side"] = "L"): PainReport =>
  ({ id: date + area + side, studentId: "s", date, area, side, level, note: "", createdAt: "" });

const base = (pains: PainReport[]) => ({
  users: [], coaches: [], students: [], days: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
  prescriptions: [{ id: "p", dayId: "d", studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: 1, reps: 1, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" }],
  sets: [{ id: "x", prescriptionId: "p", studentId: "s", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "2026-12-06T10:00:00Z" }],
  pains,
}) as unknown as Database;

describe("parsePain", () => {
  it("檢查部位、側邊、程度", () => {
    expect(parsePain({ area: "knee", level: 3 }, "2026-12-08").error).toContain("左邊");
    expect(parsePain({ area: "lowerBack", level: 11 }, "2026-12-08").error).toContain("1 至 10");
    expect(parsePain({ area: "lowerBack", level: 4, side: "L" }, "2026-12-08").value).toMatchObject({ side: null, date: "2026-12-08" });
    expect(parsePain({ area: "knee", side: "R", level: 2, date: "2027-01-01" }, "2026-12-08").value?.date).toBe("2026-12-08");
  });
});

describe("persistentPains", () => {
  it("一週內同部位 3 天以上、最近 2 天內還有 → 提醒，並列出相關主項", () => {
    const r = persistentPains(base([pain("2026-12-03", 5), pain("2026-12-05", 4), pain("2026-12-07", 3)]), "s", "2026-12-08");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ label: "左膝蓋", days: 3, trend: "better", maxLevel: 5, exercises: ["深蹲"] });
  });
  it("左右分開算；太久以前的不算", () => {
    expect(persistentPains(base([pain("2026-12-03", 5), pain("2026-12-05", 4, "knee", "R"), pain("2026-12-07", 3)]), "s", "2026-12-08")).toHaveLength(0);
    expect(persistentPains(base([pain("2026-12-01", 5), pain("2026-12-02", 4), pain("2026-12-03", 3)]), "s", "2026-12-08")).toHaveLength(0);
  });
});
