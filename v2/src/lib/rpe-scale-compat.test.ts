import { describe, expect, it } from "vitest";
import { FLAG_TONE_STYLE } from "@/components/flag-badge";
import { e1rm, weeklyProgress } from "@/lib/analytics";
import { daySummary } from "@/lib/day-summary";
import { rowsOf } from "@/lib/history-insights";
import { RPE_SCALE_VALUES, isValidRpeValue, rpeDefinition, validateRpe, validateSessionRpe } from "@/lib/input-validation";
import { rpeGapResolver } from "@/lib/rpe-target";
import { studentE1rm } from "@/lib/rpe-table";
import { buildStudentWeeklyReport } from "@/lib/student-weekly-report";
import type { Database } from "@/lib/types";

function makeBaseDb(): Database {
  return {
    users: [],
    coaches: [{ id: "c1", name: "King" }],
    students: [{ id: "s1", coachId: "c1", name: "測試學員", active: true, coachNote: "" }],
    days: [
      {
        id: "d1",
        studentId: "s1",
        date: "2026-12-21",
        title: "D1 下肢",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-12-21T10:30:00Z",
        sessionRpe: 0,
        sessionMinutes: 50,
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
        targetRpe: 8,
        loadMinKg: 100,
        loadMaxKg: 110,
        plannedKg: 105,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
    ],
    sets: [],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [],
    videos: [],
    prs: [],
  };
}

describe("全站 RPE 0＋4 至 10 統一、計算排除 0 與歷史舊資料相容", () => {
  it("RPE_SCALE_VALUES 包含 0 與 4 至 10（級距 0.5），驗證接受 0 且拒絕 0.5 至 3.5", () => {
    expect([...RPE_SCALE_VALUES]).toEqual([0, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);
    for (const v of RPE_SCALE_VALUES) {
      expect(isValidRpeValue(v)).toBe(true);
      expect(validateRpe(v)).toBeUndefined();
      expect(validateSessionRpe(v)).toBeUndefined();
      expect(rpeDefinition(v).length).toBeGreaterThan(2);
    }
    expect(rpeDefinition(0)).toContain("低於 4");

    for (const bad of [-0.5, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 10.5, 7.3]) {
      expect(isValidRpeValue(bad)).toBe(false);
      expect(validateRpe(bad)).toBeDefined();
      expect(validateSessionRpe(bad)).toBeDefined();
    }
  });

  it("單組 RPE 為 0（低於 4 / 極輕鬆）會被排除於 e1RM 與 RPE 偏差計算，不拉低平均", () => {
    const db = makeBaseDb();
    db.sets.push(
      {
        id: "set-zero",
        prescriptionId: "p1",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 140,
        reps: 5,
        rpe: 0,
        rpeSource: "picked",
        note: "極輕鬆",
        at: "2026-12-21T10:00:00Z",
      },
      {
        id: "set-real",
        prescriptionId: "p1",
        studentId: "s1",
        setNo: 2,
        isWorking: true,
        loadKg: 100,
        reps: 5,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: "2026-12-21T10:12:00Z",
      },
    );

    // 1) e1RM 計算排除 RPE 0
    expect(e1rm(140, 5, 0)).toBeNull();
    const est = studentE1rm(db, "s1");
    expect(est.byLift("squat", 140, 5, 0)).toBeNull();
    expect(est.forExercise("背蹲", 140, 5, 0).e1rm).toBeNull();

    // 週進度與歷史列中，set-zero（140 kg @0）不得把 e1RM 算成高於 set-real（100 kg @8）
    const wp = weeklyProgress(db, "s1");
    const expectedRealE1rm = est.byLift("squat", 100, 5, 8);
    expect(wp[0].squat).toBe(expectedRealE1rm);
    const insightRows = rowsOf(db, "s1");
    expect(insightRows.find((r) => r.kg === 140)?.e1rm).toBeNull();
    expect(insightRows.find((r) => r.kg === 100)?.e1rm).toBe(expectedRealE1rm);

    // 2) RPE 偏差與平均排除 RPE 0
    const gapOf = rpeGapResolver(db);
    expect(gapOf(db.prescriptions[0], db.sets[0])).toBeNull();
    expect(gapOf(db.prescriptions[0], db.sets[1])).toBe(0);

    const sum = daySummary(db, "s1", "d1");
    expect(sum?.avgRpe).toBe(8);
    expect(sum?.sessionRpe).toBe(0);

    // 3) 週報：單組 RPE 0 不拉低平均與偏差；單次 sessionRpe 0 記錄為 0 且 sRPE = 0 AU（非 NaN）
    const report = buildStudentWeeklyReport(db, "s1", "2026-12-21", "2026-12-27");
    expect(report.rpe.sets).toBe(1);
    expect(report.rpe.reportedAvg).toBe(8);
    expect(report.rpe.drift).toBe(0);
    expect(report.srpe.recordedDays).toBe(1);
    expect(report.srpe.weeklyLoadAu).toBe(0);
    expect(report.srpe.avgSessionRpe).toBe(0);
    expect(Number.isNaN(report.srpe.weeklyLoadAu)).toBe(false);
  });

  it("歷史資料庫若已有 1 至 3 的既有 RPE 與單次 sessionRpe，讀取、摘要與週報計算皆不報錯", () => {
    const db = makeBaseDb();
    db.days[0].sessionRpe = 3;
    db.days[0].sessionMinutes = 60;
    db.sets.push(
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
    );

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
