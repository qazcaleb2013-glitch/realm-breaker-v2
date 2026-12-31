import { describe, expect, it } from "vitest";
import { FLAG_TONE_STYLE } from "@/components/flag-badge";
import { daySummary } from "@/lib/day-summary";
import { RPE_SCALE_VALUES, rpeDefinition, validateRpe, validateSessionRpe } from "@/lib/input-validation";
import { buildStudentWeeklyReport } from "@/lib/student-weekly-report";
import type { Database } from "@/lib/types";

describe("全站 RPE 4 至 10 統一與歷史舊資料向下相容", () => {
  it("RPE_SCALE_VALUES 涵蓋 4 至 10（級距 0.5），且每一格皆通過驗證與有白話定義", () => {
    expect([...RPE_SCALE_VALUES]).toEqual([4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);
    for (const v of RPE_SCALE_VALUES) {
      expect(validateRpe(v)).toBeUndefined();
      expect(validateSessionRpe(v)).toBeUndefined();
      expect(rpeDefinition(v).length).toBeGreaterThan(2);
    }
  });

  it("歷史資料庫若已有小於 4 的單組 RPE 與單次 sessionRpe，讀取、摘要與週報計算皆不報錯", () => {
    const db: Database = {
      users: [],
      coaches: [{ id: "c1", name: "King" }],
      students: [{ id: "s1", coachId: "c1", name: "舊資料學員", active: true, coachNote: "" }],
      days: [
        {
          id: "d1",
          studentId: "s1",
          date: "2026-12-21",
          title: "D1 下肢",
          weekNo: 1,
          isD2: false,
          completedAt: "2026-12-21T10:30:00Z",
          sessionRpe: 3,
          sessionMinutes: 60,
        },
      ],
      prescriptions: [
        {
          id: "p1",
          dayId: "d1",
          studentId: "s1",
          order: 0,
          exercise: "背蹲",
          isMain: true,
          sets: 2,
          reps: 5,
          targetRpe: 7,
          loadMinKg: 100,
          loadMaxKg: 110,
          plannedKg: 105,
          volumeMode: "anchored",
          maxExtraSets: 0,
          note: "",
        },
      ],
      sets: [
        {
          id: "set1",
          prescriptionId: "p1",
          studentId: "s1",
          setNo: 1,
          isWorking: true,
          loadKg: 100,
          reps: 5,
          rpe: 2,
          rpeSource: "picked",
          note: "",
          at: "2026-12-21T10:00:00Z",
        },
        {
          id: "set2",
          prescriptionId: "p1",
          studentId: "s1",
          setNo: 2,
          isWorking: true,
          loadKg: 105,
          reps: 5,
          rpe: 3.5,
          rpeSource: "picked",
          note: "",
          at: "2026-12-21T10:12:00Z",
        },
      ],
      adjustments: [],
      readiness: [],
      threads: [],
      cycles: [],
      videos: [],
      prs: [],
    };

    const sum = daySummary(db, "s1", "d1");
    expect(sum).not.toBeNull();
    expect(sum?.sessionRpe).toBe(3);
    expect(sum?.avgRpe).toBe(2.8);

    const report = buildStudentWeeklyReport(db, "s1", "2026-12-21", "2026-12-27");
    expect(report.srpe.weeklyLoadAu).toBe(180);
    expect(report.srpe.avgSessionRpe).toBe(3);
    expect(report.rpe.reportedAvg).toBe(2.8);
    expect(rpeDefinition(3)).toBe("RPE 3");
  });

  it("共用 FlagBadge 紅黃綠旗標與品牌橘色分離", () => {
    expect(FLAG_TONE_STYLE.red.badge).not.toContain("bg-brand");
    expect(FLAG_TONE_STYLE.red.dot).not.toContain("bg-brand");
    expect(FLAG_TONE_STYLE.yellow.badge).not.toContain("bg-brand");
    expect(FLAG_TONE_STYLE.green.badge).not.toContain("bg-brand");
  });
});
