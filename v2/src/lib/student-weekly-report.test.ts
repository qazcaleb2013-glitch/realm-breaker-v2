import { describe, expect, it } from "vitest";
import { deepFreeze } from "@/lib/db";
import { addDays } from "@/lib/dates";
import { coachInbox } from "@/lib/inbox";
import {
  buildStudentWeeklyReport,
  isStudentWeekComplete,
  isStudentWeekTriggerComplete,
  saveManualStudentWeeklyReport,
  syncStudentWeeklyReport,
} from "@/lib/student-weekly-report";
import type { Database } from "@/lib/types";

function sampleDb(): Database {
  const curWeek = "2026-12-21";
  const db: Database = {
    users: [],
    coaches: [{ id: "c1", name: "King" }],
    students: [{ id: "s1", coachId: "c1", name: "阿哲", active: true, coachNote: "" }],
    cycles: [{ id: "cy1", studentId: "s1", name: "基礎力量週期", startWeek: "2026-11-23", weeks: 8 }],
    days: [],
    prescriptions: [],
    sets: [],
    adjustments: [],
    readiness: [],
    threads: [],
    videos: [],
    pains: [],
    prs: [],
  };

  // 建立前 4 週歷史（11/23, 11/30, 12/07, 12/14）與本週（12/21）
  for (let w = -4; w <= 0; w++) {
    const ws = addDays(curWeek, w * 7);
    const d1Id = `d-${ws}-1`;
    const d2Id = `d-${ws}-2`;
    const isCur = w === 0;

    db.days.push(
      {
        id: d1Id,
        studentId: "s1",
        date: ws,
        title: "下肢主項",
        weekNo: w + 5,
        isD2: false,
        completedAt: `${ws}T11:20:00.000Z`,
        sessionRpe: isCur ? 8.5 : 7,
        sessionMinutes: isCur ? 95 : 70, // 本週 D1 超時（95 vs 基準 70 = +35.7%）
        feeling: isCur ? 3 : 4,
      },
      {
        id: d2Id,
        studentId: "s1",
        date: addDays(ws, 2),
        title: "上肢與硬舉",
        weekNo: w + 5,
        isD2: true,
        completedAt: `${addDays(ws, 2)}T11:10:00.000Z`,
        sessionRpe: isCur ? 8 : 7,
        sessionMinutes: isCur ? 72 : 70,
        feeling: 4,
      },
    );

    const sqKg = 140 + (w + 4) * 2.5; // 140 -> 150
    const bpKg = 95 + (w + 4) * 1.25; // 95 -> 100
    const dlKg = 165 + (w + 4) * 2.5; // 165 -> 175
    const rowKg = 70 + (w + 4) * 2.5; // 70 -> 80

    db.prescriptions.push(
      {
        id: `rx-sq-${ws}`,
        dayId: d1Id,
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 3,
        reps: 5,
        targetRpe: 8,
        loadMinKg: sqKg - 2.5,
        loadMaxKg: sqKg + 2.5,
        plannedKg: sqKg,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: `rx-row-${ws}`,
        dayId: d1Id,
        studentId: "s1",
        order: 1,
        exercise: "槓鈴划船",
        isMain: false,
        sets: 3,
        reps: 8,
        targetRpe: 8,
        loadMinKg: 0,
        loadMaxKg: 0,
        plannedKg: 0,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: `rx-bp-${ws}`,
        dayId: d2Id,
        studentId: "s1",
        order: 0,
        exercise: "賽推",
        isMain: true,
        sets: 3,
        reps: 5,
        targetRpe: 7.5,
        loadMinKg: bpKg - 2.5,
        loadMaxKg: bpKg + 2.5,
        plannedKg: bpKg,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: `rx-dl-${ws}`,
        dayId: d2Id,
        studentId: "s1",
        order: 1,
        exercise: "傳統硬舉",
        isMain: true,
        sets: 2,
        reps: 3,
        targetRpe: 8,
        loadMinKg: dlKg - 2.5,
        loadMaxKg: dlKg + 2.5,
        plannedKg: dlKg,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: `rx-pu-${ws}`,
        dayId: d2Id,
        studentId: "s1",
        order: 2,
        exercise: "引體向上",
        isMain: false,
        sets: 3,
        reps: 8,
        targetRpe: 8,
        effort: "rir",
        targetRir: 2,
        loadMinKg: 0,
        loadMaxKg: 0,
        plannedKg: 0,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
    );

    // 寫入正式組紀錄（本週深蹲 RPE 從 8 飄升到 9）
    for (let sNo = 1; sNo <= 3; sNo++) {
      db.sets.push({
        id: `set-sq-${ws}-${sNo}`,
        prescriptionId: `rx-sq-${ws}`,
        studentId: "s1",
        setNo: sNo,
        isWorking: true,
        loadKg: sqKg,
        reps: 5,
        rpe: isCur ? 8 + (sNo - 1) * 0.5 : 8,
        rpeSource: "picked",
        note: "",
        at: `${ws}T10:${10 + sNo * 5}:00.000Z`,
      });
      db.sets.push({
        id: `set-row-${ws}-${sNo}`,
        prescriptionId: `rx-row-${ws}`,
        studentId: "s1",
        setNo: sNo,
        isWorking: true,
        loadKg: rowKg,
        reps: 8,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: `${ws}T10:${35 + sNo * 3}:00.000Z`,
      });
      db.sets.push({
        id: `set-bp-${ws}-${sNo}`,
        prescriptionId: `rx-bp-${ws}`,
        studentId: "s1",
        setNo: sNo,
        isWorking: true,
        loadKg: bpKg,
        reps: 5,
        rpe: 7.5,
        rpeSource: "picked",
        note: "",
        at: `${addDays(ws, 2)}T10:${10 + sNo * 4}:00.000Z`,
      });
      db.sets.push({
        id: `set-pu-${ws}-${sNo}`,
        prescriptionId: `rx-pu-${ws}`,
        studentId: "s1",
        setNo: sNo,
        isWorking: true,
        loadKg: 0,
        reps: isCur ? 9 : 8,
        rpe: 8,
        rir: 2,
        note: "",
        at: `${addDays(ws, 2)}T10:${45 + sNo * 3}:00.000Z`,
      });
    }
    for (let sNo = 1; sNo <= 2; sNo++) {
      db.sets.push({
        id: `set-dl-${ws}-${sNo}`,
        prescriptionId: `rx-dl-${ws}`,
        studentId: "s1",
        setNo: sNo,
        isWorking: true,
        loadKg: dlKg,
        reps: 3,
        rpe: 8,
        rpeSource: "picked",
        note: "",
        at: `${addDays(ws, 2)}T10:${30 + sNo * 5}:00.000Z`,
      });
    }

    // 晨檢數據（前 4 週穩定，本週睡眠略降、握力下降）
    for (let d = 0; d < 4; d++) {
      const rdDate = addDays(ws, d);
      db.readiness.push({
        id: `rd-${rdDate}`,
        studentId: "s1",
        date: rdDate,
        sleepHours: isCur ? (d % 2 === 0 ? 5.5 : 6.5) : 7.5,
        hrv: isCur ? 52 : 62,
        restingHr: isCur ? 64 : 58,
        gripKg: isCur ? 44 : 50,
        steps: 7000,
        bodyweightKg: 82,
        soreness: isCur ? 4 : 2,
        stress: 2,
        mood: 3,
        bodyFeel: isCur ? 2 : 4,
      });
    }
  }

  db.pains!.push({
    id: "pain-1",
    studentId: "s1",
    date: "2026-12-23",
    area: "lowerBack",
    side: null,
    level: 4,
    note: "硬舉後微緊",
    createdAt: "2026-12-23T12:00:00.000Z",
  });

  return db;
}

describe("buildStudentWeeklyReport 九大指標計算與唯讀安全", () => {
  it("在不修改凍結資料庫的前提下算出全部 9 項指標且不含破折號", () => {
    const frozen = deepFreeze(sampleDb());
    const report = buildStudentWeeklyReport(frozen, "s1", "2026-12-21", "2026-12-27");

    expect(report.completion).toMatchObject({
      plannedDays: 2,
      doneDays: 2,
      skippedDays: 0,
      todoDays: 0,
      isComplete: true,
    });

    // 1. RPE：深蹲 8, 8.5, 9 平均 8.5 vs 目標 8 (+0.5)，組間飄移 +1；臥推 7.5 vs 7.5；硬舉 8 vs 8
    expect(report.rpe.sets).toBe(8);
    expect(report.rpe.withinSessionDrift).not.toBeNull();
    const sqRpe = report.rpe.lifts.find((l) => l.lift === "squat")!;
    expect(sqRpe.reportedAvg).toBe(8.5);
    expect(sqRpe.drift).toBe(0.5);

    // 2. 睡眠：5.5 與 6.5 平均 6.0，較基準 7.5 少 1.5 小時 -> 紅燈
    expect(report.sleep.avgHours).toBe(6);
    expect(report.sleep.sdHours).toBe(0.5);
    expect(report.sleep.deltaVsBaseline).toBe(-1.5);
    expect(report.sleep.flag).toBe("red");

    // 3. 主項負荷推進：深蹲 147.5 -> 150、臥推 98.75 -> 100、硬舉 172.5 -> 175
    const sqProg = report.loadProgression.lifts.find((l) => l.lift === "squat")!;
    expect(sqProg.topKg).toBe(150);
    expect(sqProg.lastWeekTopKg).toBe(147.5);
    expect(sqProg.topDeltaKg).toBe(2.5);
    expect(report.loadProgression.tonnageChangePct).toBeGreaterThan(0);

    // 4. e1RM：三大項皆有個人表換算值與 6 週序列
    const sqE1rm = report.e1rm.lifts.find((l) => l.lift === "squat")!;
    expect(sqE1rm.currentKg).toBeGreaterThan(170);
    expect(sqE1rm.weeklyRatePct).not.toBeNull();
    expect(sqE1rm.series.filter((x) => x.e1rmKg !== null).length).toBe(5);

    // 5. sRPE：D1 8.5*95=808, D2 8*72=576 => 1384 AU；前 4 週每週 7*70*2 = 980 AU => ACWR 1.41
    expect(report.srpe.weeklyLoadAu).toBe(1384);
    expect(report.srpe.chronicLoadAu).toBe(980);
    expect(report.srpe.acwr).toBe(1.41);
    expect(report.srpe.flag).toBe("yellow");

    // 6. 訓練時長：平常基準 70 分鐘，D1 95 分鐘 (+35.7% > 20%) 超時 1 堂；若改設門檻 40% 則不超時
    expect(report.duration.typicalMinutes).toBe(70);
    expect(report.duration.overrunCount).toBe(1);
    const looser = buildStudentWeeklyReport(frozen, "s1", "2026-12-21", "2026-12-27", {
      overrunThresholdPct: 40,
    });
    expect(looser.duration.overrunCount).toBe(0);

    // 7. 恢復整合：靜態心跳 +6 bpm、HRV -16.1%、握力 44 vs 50 (-12%)、下背不適 4/10 -> 紅燈
    expect(report.recovery.flag).toBe("red");
    const grip = report.recovery.metrics.find((m) => m.key === "gripKg")!;
    expect(grip.currentAvg).toBe(44);
    expect(grip.baselineMedian).toBe(50);
    expect(grip.deltaPct).toBe(-12);
    expect(grip.flag).toBe("red");
    expect(report.recovery.pains[0]).toMatchObject({ label: "下背", maxLevel: 4 });

    // 8. 輔助項：划船 77.5 -> 80 kg 進步，自重引體 8 -> 9 下進步
    expect(report.accessories.counts.up).toBe(2);
    expect(report.accessories.flag).toBe("green");

    // 9. 六大動作模式：蹲、鉸鏈、水平推、水平拉、垂直拉皆有紀錄，推拉平衡綠燈，且說明文字無假設或未定義字眼
    expect(report.sixPatterns.balance.flag).toBe("green");
    expect(report.sixPatterns.classificationNote).not.toMatch(/假設|未定義|尚未另/);

    // 確認所有產生的前台文字皆不含破折號（em-dash / en-dash）
    const serialized = JSON.stringify(report);
    expect(serialized).not.toMatch(/[—–―─]/);
  });

  it("缺少晨檢、握力、sRPE 與時長時誠實標示缺資料，絕不捏造數值", () => {
    const db: Database = {
      users: [],
      coaches: [{ id: "c1", name: "King" }],
      students: [{ id: "s1", coachId: "c1", name: "新手", active: true, coachNote: "" }],
      days: [{ id: "d1", studentId: "s1", date: "2026-12-21", title: "", weekNo: 1, isD2: false, completedAt: "2026-12-21T10:01:00Z" }],
      prescriptions: [
        { id: "p1", dayId: "d1", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true, sets: 2, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 100, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      ],
      // 同時間批次補登且 rpeSource 為 default
      sets: [
        { id: "s-1", prescriptionId: "p1", studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, rpeSource: "default", note: "", at: "2026-12-21T10:00:00Z" },
        { id: "s-2", prescriptionId: "p1", studentId: "s1", setNo: 2, isWorking: true, loadKg: 100, reps: 5, rpe: 8, rpeSource: "default", note: "", at: "2026-12-21T10:01:00Z" },
      ],
      adjustments: [],
      readiness: [],
      threads: [],
      cycles: [],
      videos: [],
    };
    const r = buildStudentWeeklyReport(db, "s1", "2026-12-21", "2026-12-27");
    expect(r.rpe.flag).toBe("none");
    expect(r.sleep.flag).toBe("none");
    expect(r.srpe.weeklyLoadAu).toBeNull();
    expect(r.srpe.acwr).toBeNull();
    expect(r.duration.avgActualMinutes).toBeNull();
    expect(r.duration.sessions[0].batchLogged).toBe(true);
    expect(r.recovery.flag).toBe("none");
    expect(r.recovery.missingMetrics).toEqual(expect.arrayContaining(["靜態心跳", "HRV", "睡眠", "握力基準"]));
    expect(r.overall.dataGaps.length).toBeGreaterThanOrEqual(5);
  });
});

describe("週報完課觸發、不按順序完成、沒練處理、教練手動重算與通知", () => {
  function weekDb(): Database {
    return {
      users: [],
      coaches: [{ id: "c1", name: "教練" }],
      students: [{ id: "s1", coachId: "c1", name: "小宇", active: true, coachNote: "" }],
      days: [
        { id: "d1", studentId: "s1", date: "2026-12-21", title: "D1", weekNo: 1, isD2: false },
        { id: "d2", studentId: "s1", date: "2026-12-23", title: "D2", weekNo: 1, isD2: false },
        { id: "d3", studentId: "s1", date: "2026-12-25", title: "D3", weekNo: 1, isD2: false },
      ],
      prescriptions: [
        { id: "p1", dayId: "d1", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true, sets: 1, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 100, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "" },
        { id: "p2", dayId: "d2", studentId: "s1", order: 0, exercise: "賽推", isMain: true, sets: 1, reps: 5, targetRpe: 8, loadMinKg: 80, loadMaxKg: 80, plannedKg: 80, volumeMode: "anchored", maxExtraSets: 0, note: "" },
        { id: "p3", dayId: "d3", studentId: "s1", order: 0, exercise: "傳統硬舉", isMain: true, sets: 1, reps: 5, targetRpe: 8, loadMinKg: 120, loadMaxKg: 120, plannedKg: 120, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      ],
      sets: [],
      adjustments: [],
      readiness: [],
      threads: [],
      cycles: [],
      videos: [],
    };
  }

  it("僅逐組記滿組數不會自動觸發週報；必須按下「完成課表」（或「這天沒練」）處理完最後一天才觸發", () => {
    const db = weekDb();
    // D1 按「完成課表」並填妥單次 RPE 與時長
    db.days[0].completedAt = "2026-12-21T10:00:00Z";
    db.days[0].sessionRpe = 7.5;
    db.days[0].sessionMinutes = 60;
    expect(syncStudentWeeklyReport(db, "s1", "d1").triggered).toBe(false);

    // 跳過 D2 先把 D3 組數做滿，但尚未按「完成課表」（completedAt 為空）
    db.sets.push({
      id: "set3",
      prescriptionId: "p3",
      studentId: "s1",
      setNo: 1,
      isWorking: true,
      loadKg: 120,
      reps: 5,
      rpe: 8,
      note: "",
      at: "2026-12-24T10:00:00Z",
    });
    expect(syncStudentWeeklyReport(db, "s1", "d3", { allowTrigger: false }).triggered).toBe(false);

    // 把中間的 D2 標記為「這天沒練」：因為 D3 雖記滿組數但尚未按「完成課表」，此時仍不應提前觸發週報！
    db.days[1].skipped = true;
    expect(isStudentWeekTriggerComplete(db, "s1", "2026-12-21")).toBe(false);
    const notYet = syncStudentWeeklyReport(db, "s1", "d2", {
      today: "2026-12-25",
      now: new Date("2026-12-25T11:30:00Z"),
    });
    expect(notYet.triggered).toBe(false);
    expect(db.studentWeeklyReports ?? []).toHaveLength(0);

    // 學員回到 D3 按下「完成課表」並送出單次 RPE 與時長：最後一天正式完成，立即觸發並寫入週報
    db.days[2].completedAt = "2026-12-25T12:00:00Z";
    db.days[2].sessionRpe = 8;
    db.days[2].sessionMinutes = 65;
    expect(isStudentWeekTriggerComplete(db, "s1", "2026-12-21")).toBe(true);
    const hit = syncStudentWeeklyReport(db, "s1", "d3", {
      today: "2026-12-25",
      now: new Date("2026-12-25T12:00:00Z"),
    });
    expect(hit.triggered).toBe(true);
    expect(db.studentWeeklyReports).toHaveLength(1);
    expect(hit.record?.version).toBe(1);
    expect(hit.record?.report.completion).toMatchObject({ doneDays: 2, skippedDays: 1, todoDays: 0, isComplete: true });
    // D1 (7.5*60=450) + D3 (8*65=520) = 970 AU，首次產出即完整包含單次 RPE 與時長
    expect(hit.record?.report.srpe.weeklyLoadAu).toBe(970);

    // 後續修改課後感覺或組數：原地更新同一筆週報，不重複觸發首次通知，也不產生第二筆
    db.days[2].feeling = 4;
    const followUp = syncStudentWeeklyReport(db, "s1", "d3", {
      today: "2026-12-25",
      now: new Date("2026-12-25T12:01:00Z"),
      allowTrigger: false,
    });
    expect(followUp.triggered).toBe(false);
    expect(db.studentWeeklyReports).toHaveLength(1);

    // 教練待辦收件匣出現週報通知，點處理完即隱藏
    const inbox = coachInbox(db, "c1", "2026-12-25", "2026-12-25T12:05:00Z");
    const item = inbox.find((i) => i.kind === "weekly-report");
    expect(item).toBeDefined();
    expect(item?.href).toBe("/coach/report?studentId=s1&week=2026-12-21");
    db.inboxDone = [{ coachId: "c1", key: item!.key, at: "2026-12-25T12:06:00Z" }];
    expect(coachInbox(db, "c1", "2026-12-25").some((i) => i.kind === "weekly-report")).toBe(false);

    // 教練手動重新產生：維持單一紀錄並將版次 +1
    const regen = saveManualStudentWeeklyReport(db, "s1", "2026-12-21", { today: "2026-12-25" });
    expect(regen?.version).toBe(2);
    expect(regen?.trigger).toBe("manual");
    expect(db.studentWeeklyReports).toHaveLength(1);
  });

  it("舊資料相容：過往僅靠記滿正式組數完課（無 completedAt 與 sessionRpe）的歷史週次仍可正常算完課與產出報表", () => {
    const db = weekDb();
    db.sets.push(
      { id: "s1", prescriptionId: "p1", studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-21T10:00:00Z" },
      { id: "s2", prescriptionId: "p2", studentId: "s1", setNo: 1, isWorking: true, loadKg: 80, reps: 5, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-23T10:00:00Z" },
      { id: "s3", prescriptionId: "p3", studentId: "s1", setNo: 1, isWorking: true, loadKg: 120, reps: 5, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-25T10:00:00Z" },
    );
    // 不觸發新機制自動推播，但歷史完課判定與手動報表數據完全保留
    expect(isStudentWeekTriggerComplete(db, "s1", "2026-12-21")).toBe(false);
    expect(isStudentWeekComplete(db, "s1", "2026-12-21")).toBe(true);
    const frozen = deepFreeze(db);
    const report = buildStudentWeeklyReport(frozen, "s1", "2026-12-21", "2026-12-28");
    expect(report.completion).toMatchObject({ plannedDays: 3, doneDays: 3, todoDays: 0, isComplete: true });
    expect(report.loadProgression.totalTonnageKg).toBe(1500);
    expect(report.srpe.weeklyLoadAu).toBeNull();
  });

  it("整週全部標記沒練（0 天完成）時不自動觸發週報", () => {
    const db = weekDb();
    for (const d of db.days) d.skipped = true;
    expect(isStudentWeekComplete(db, "s1", "2026-12-21")).toBe(false);
    expect(syncStudentWeeklyReport(db, "s1", "d3").triggered).toBe(false);
    expect(db.studentWeeklyReports ?? []).toHaveLength(0);
  });
});
