import { describe, expect, it } from "vitest";
import { daySummary } from "@/lib/day-summary";
import { studentE1rm } from "@/lib/rpe-table";
import {
  DEFAULT_SHARE_CARD_OPTIONS,
  SHARE_CARD_LAYOUTS,
  activeVolumeStats,
  buildShareCardData,
  formatBestSet,
  formatDurationSeconds,
  formatE1rm,
  formatSessionRpe,
  formatShareDate,
  formatTonnageKg,
  shareCardFilename,
} from "@/lib/share-card";
import type { Database } from "@/lib/types";

function makeBaseDb(): Database {
  return {
    users: [],
    coaches: [{ id: "c1", name: "教練" }],
    students: [{ id: "s1", coachId: "c1", name: "王小明", active: true, coachNote: "" }],
    days: [
      {
        id: "d-prev",
        studentId: "s1",
        date: "2026-04-06",
        title: "硬舉 強度",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-04-06T12:00:00Z",
      },
      {
        id: "d1",
        studentId: "s1",
        date: "2026-04-13",
        title: "下肢 容量",
        weekNo: 2,
        isD2: false,
      },
      {
        id: "d2",
        studentId: "s1",
        date: "2026-04-15",
        title: "上肢 技術",
        weekNo: 2,
        isD2: true,
      },
      {
        id: "d3",
        studentId: "s1",
        date: "2026-04-17",
        title: "硬舉 強度",
        weekNo: 2,
        isD2: false,
        completedAt: "2026-04-17T13:30:00Z",
        sessionRpe: 8.5,
        sessionMinutes: 85,
      },
    ],
    prescriptions: [
      {
        id: "rx-prev-dl",
        dayId: "d-prev",
        studentId: "s1",
        order: 0,
        exercise: "硬舉",
        isMain: true,
        sets: 3,
        reps: 3,
        targetRpe: 8,
        loadMinKg: 150,
        loadMaxKg: 160,
        plannedKg: 155,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-d3-dl",
        dayId: "d3",
        studentId: "s1",
        order: 0,
        exercise: "硬舉",
        isMain: true,
        sets: 4,
        reps: 3,
        targetRpe: 8,
        loadMinKg: 155,
        loadMaxKg: 170,
        plannedKg: 162.5,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-d3-acc",
        dayId: "d3",
        studentId: "s1",
        order: 1,
        exercise: "RDL",
        isMain: false,
        sets: 3,
        reps: 8,
        targetRpe: 7.5,
        loadMinKg: 90,
        loadMaxKg: 100,
        plannedKg: 95,
        volumeMode: "capacity",
        maxExtraSets: 1,
        note: "",
      },
    ],
    sets: [
      // 上週硬舉 155 × 3，用來比較本週是否破 PR
      {
        id: "set-prev-1",
        prescriptionId: "rx-prev-dl",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 155,
        reps: 3,
        rpe: 8,
        note: "",
        at: "2026-04-06T11:00:00Z",
      },
      // 熱身組（不計入預設工作組總噸位，開啟「包含熱身組」才納入）
      {
        id: "set-w1",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 1,
        isWorking: false,
        loadKg: 70,
        reps: 5,
        rpe: 0,
        note: "",
        at: "2026-04-17T11:50:00Z",
      },
      {
        id: "set-w2",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 2,
        isWorking: false,
        loadKg: 120,
        reps: 3,
        rpe: 0,
        note: "",
        at: "2026-04-17T11:55:00Z",
      },
      // 正式組（從 12:00:00 到 13:25:20，共 85 分 20 秒，每隔 <= 15 分鐘無中斷）
      {
        id: "set-1",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 3,
        isWorking: true,
        loadKg: 165,
        reps: 3,
        rpe: 8.5,
        note: "",
        at: "2026-04-17T12:00:00Z",
      },
      {
        id: "set-2",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 4,
        isWorking: true,
        loadKg: 150,
        reps: 3,
        rpe: 7.5,
        note: "",
        at: "2026-04-17T12:12:00Z",
      },
      {
        id: "set-3",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 5,
        isWorking: true,
        loadKg: 150,
        reps: 3,
        rpe: 8,
        note: "",
        at: "2026-04-17T12:25:00Z",
      },
      {
        id: "set-4",
        prescriptionId: "rx-d3-dl",
        studentId: "s1",
        setNo: 6,
        isWorking: true,
        loadKg: 150,
        reps: 3,
        rpe: 8,
        note: "",
        at: "2026-04-17T12:38:00Z",
      },
      // 輔助項正式組
      {
        id: "set-5",
        prescriptionId: "rx-d3-acc",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 100,
        reps: 8,
        rpe: 7.5,
        note: "",
        at: "2026-04-17T12:52:00Z",
      },
      {
        id: "set-6",
        prescriptionId: "rx-d3-acc",
        studentId: "s1",
        setNo: 2,
        isWorking: true,
        loadKg: 100,
        reps: 8,
        rpe: 8,
        note: "",
        at: "2026-04-17T13:06:00Z",
      },
      {
        id: "set-7",
        prescriptionId: "rx-d3-acc",
        studentId: "s1",
        setNo: 3,
        isWorking: true,
        loadKg: 100,
        reps: 8,
        rpe: 8,
        note: "",
        at: "2026-04-17T13:18:00Z",
      },
      {
        id: "set-8",
        prescriptionId: "rx-d3-acc",
        studentId: "s1",
        setNo: 4,
        isWorking: true,
        loadKg: 100,
        reps: 8,
        rpe: 8.5,
        note: "",
        at: "2026-04-17T13:25:20Z",
      },
    ],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [{ id: "cyc1", studentId: "s1", name: "備賽週期", startWeek: "2026-04-06", weeks: 6 }],
    videos: [],
  };
}

describe("share-card data calculations", () => {
  it("計算總噸位（含熱身與不含熱身），與 daySummary 完全一致", () => {
    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3");
    const summary = daySummary(db, "s1", "d3");

    expect(card).not.toBeNull();
    // 正式組：165*3 + 150*3*3 + 100*8*4 = 495 + 1350 + 3200 = 5045
    // 熱身組：70*5 + 120*3 = 350 + 360 = 710
    expect(card!.tonnageWorkingKg).toBe(5045);
    expect(card!.tonnageWorkingKg).toBe(summary!.volumeKg);
    expect(card!.tonnageWithWarmupKg).toBe(5755);
    expect(card!.hasWarmupSets).toBe(true);

    expect(activeVolumeStats(card!, false)).toEqual({ tonnageKg: 5045, sets: 8, reps: 44 });
    expect(activeVolumeStats(card!, true)).toEqual({ tonnageKg: 5755, sets: 10, reps: 52 });
  });

  it("執行時間優先對齊 sessionMinutes 並保留精確秒數；手動改過時長則採手動值", () => {
    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;
    // sessionMinutes = 85 與首末組實測 85 分 20 秒相符，保留精確秒數 5120 秒
    expect(card.durationSeconds).toBe(85 * 60 + 20);
    expect(card.durationSource).toBe("session_with_timing");
    expect(formatDurationSeconds(card.durationSeconds)).toBe("85分 20秒");

    // 學生手動修改 sessionMinutes 為 90 分鐘時，改採 90 分鐘
    db.days.find((d) => d.id === "d3")!.sessionMinutes = 90;
    const manualCard = buildShareCardData(db, "s1", "d3")!;
    expect(manualCard.durationSeconds).toBe(90 * 60);
    expect(manualCard.durationSource).toBe("session");
    expect(formatDurationSeconds(manualCard.durationSeconds)).toBe("90 分鐘");

    // 未填 sessionMinutes 時，自動採用首組正式組到末組時間（排除 >15 分鐘中斷）
    db.days.find((d) => d.id === "d3")!.sessionMinutes = null;
    const timingCard = buildShareCardData(db, "s1", "d3")!;
    expect(timingCard.durationSeconds).toBe(85 * 60 + 20);
    expect(timingCard.durationSource).toBe("timing");
  });

  it("重用 studentE1rm 計算主項最佳組與估計 e1RM，並排除熱身組、替代動作與 RPE 0", () => {
    const db = makeBaseDb();
    // 新增一組更重但標記替代動作的組，應被忽略
    db.sets.push({
      id: "set-sub",
      prescriptionId: "rx-d3-dl",
      studentId: "s1",
      setNo: 7,
      isWorking: true,
      loadKg: 200,
      reps: 3,
      rpe: 8,
      substitute: "六角槓硬舉",
      note: "",
      at: "2026-04-17T13:26:00Z",
    });

    const card = buildShareCardData(db, "s1", "d3")!;
    const expectedE1rm = studentE1rm(db, "s1").forExercise("硬舉", 165, 3, 8.5).e1rm;

    expect(card.bestMainSet).toEqual({
      exercise: "硬舉",
      loadKg: 165,
      reps: 3,
      rpe: 8.5,
      e1rmKg: expectedE1rm,
    });
    expect(card.estimatedE1rmKg).toBe(expectedE1rm);
    expect(formatBestSet(card.bestMainSet)).toBe("硬舉 165 kg × 3");

    // 若最重組的 RPE 為 0（低於 4），該組 e1RM 為 null，但會退回找其他主項有效組的最高 e1RM（150 × 3 @7.5 > @8）
    db.sets.find((s) => s.id === "set-1")!.rpe = 0;
    const rpe0Card = buildShareCardData(db, "s1", "d3")!;
    expect(rpe0Card.bestMainSet?.loadKg).toBe(165);
    expect(rpe0Card.bestMainSet?.e1rmKg).toBeNull();
    const expectedBackoffE1rm = studentE1rm(db, "s1").forExercise("硬舉", 150, 3, 7.5).e1rm;
    expect(rpe0Card.estimatedE1rmKg).toBe(expectedBackoffE1rm);
  });

  it("正確帶出訓練日名稱、日期、PR 徽章、單次 RPE，且預設不顯示學生姓名", () => {
    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;

    expect(card.dayName).toBe("D3 硬舉 強度");
    expect(card.programLabel).toBe("W2 D3");
    expect(card.date).toBe("2026-04-17");
    expect(formatShareDate(card.date)).toBe("2026/04/17");
    expect(card.studentName).toBe("王小明");
    expect(card.sessionRpe).toBe(8.5);
    expect(card.prRecords).toEqual([{ exercise: "硬舉", loadKg: 165, reps: 3 }]);
    expect(DEFAULT_SHARE_CARD_OPTIONS.showStudentName).toBe(false);
  });

  it("處理缺少資料與邊界情境（無組數、無主項、無時長、RPE 0、找不到該日）", () => {
    const db = makeBaseDb();
    // d1 沒有任何組數與時長
    const emptyCard = buildShareCardData(db, "s1", "d1")!;
    expect(emptyCard.tonnageWorkingKg).toBe(0);
    expect(emptyCard.tonnageWithWarmupKg).toBe(0);
    expect(emptyCard.hasWarmupSets).toBe(false);
    expect(emptyCard.durationSeconds).toBeNull();
    expect(emptyCard.durationSource).toBe("none");
    expect(emptyCard.bestMainSet).toBeNull();
    expect(emptyCard.estimatedE1rmKg).toBeNull();
    expect(emptyCard.sessionRpe).toBeNull();
    expect(emptyCard.prRecords).toEqual([]);

    // 單次 RPE 0 顯示為 RPE <4
    db.days.find((d) => d.id === "d1")!.sessionRpe = 0;
    const easyCard = buildShareCardData(db, "s1", "d1")!;
    expect(formatSessionRpe(easyCard.sessionRpe)).toBe("RPE <4");

    // 找不到日期或其他學員的日期回傳 null
    expect(buildShareCardData(db, "s1", "not-found")).toBeNull();
    expect(buildShareCardData(db, "other-student", "d3")).toBeNull();
  });

  it("排除超過 15 分鐘的中斷間隔，避免灌水執行時間", () => {
    const db = makeBaseDb();
    db.days.push({
      id: "d-break",
      studentId: "s1",
      date: "2026-04-18",
      title: "深蹲",
      weekNo: 2,
      isD2: false,
    });
    db.prescriptions.push({
      id: "rx-break",
      dayId: "d-break",
      studentId: "s1",
      order: 0,
      exercise: "低槓深蹲",
      isMain: true,
      sets: 3,
      reps: 5,
      targetRpe: 8,
      loadMinKg: 100,
      loadMaxKg: 120,
      plannedKg: 110,
      volumeMode: "anchored",
      maxExtraSets: 0,
      note: "",
    });
    db.sets.push(
      {
        id: "sb-1",
        prescriptionId: "rx-break",
        studentId: "s1",
        setNo: 1,
        isWorking: true,
        loadKg: 110,
        reps: 5,
        rpe: 8,
        note: "",
        at: "2026-04-18T10:00:00Z",
      },
      // 間隔 5 分 10 秒（計入）
      {
        id: "sb-2",
        prescriptionId: "rx-break",
        studentId: "s1",
        setNo: 2,
        isWorking: true,
        loadKg: 110,
        reps: 5,
        rpe: 8,
        note: "",
        at: "2026-04-18T10:05:10Z",
      },
      // 間隔 30 分鐘（超過 15 分鐘中斷，不計入）
      {
        id: "sb-3",
        prescriptionId: "rx-break",
        studentId: "s1",
        setNo: 3,
        isWorking: true,
        loadKg: 110,
        reps: 5,
        rpe: 8,
        note: "",
        at: "2026-04-18T10:35:10Z",
      },
      // 間隔 4 分 05 秒（計入）
      {
        id: "sb-4",
        prescriptionId: "rx-break",
        studentId: "s1",
        setNo: 4,
        isWorking: true,
        loadKg: 110,
        reps: 5,
        rpe: 8.5,
        note: "",
        at: "2026-04-18T10:39:15Z",
      },
    );

    const card = buildShareCardData(db, "s1", "d-break")!;
    expect(card.durationSeconds).toBe(5 * 60 + 10 + 4 * 60 + 5);
    expect(card.durationHasBreak).toBe(true);
    expect(formatDurationSeconds(card.durationSeconds)).toBe("9分 15秒");
  });

  it("格式化工具輸出符合台灣用語與參考圖格式", () => {
    expect(formatTonnageKg(9480)).toBe("9,480 公斤");
    expect(formatTonnageKg(0)).toBe("0 公斤");
    expect(formatDurationSeconds(85 * 60 + 20)).toBe("85分 20秒");
    expect(formatDurationSeconds(62 * 60 + 5)).toBe("62分 05秒");
    expect(formatDurationSeconds(75 * 60)).toBe("75 分鐘");
    expect(formatDurationSeconds(45)).toBe("45 秒");
    expect(formatDurationSeconds(0)).toBeNull();
    expect(formatDurationSeconds(null)).toBeNull();
    expect(formatE1rm(192.5)).toBe("192.5 kg");
    expect(formatE1rm(190)).toBe("190 kg");
    expect(formatE1rm(null)).toBeNull();
    expect(formatSessionRpe(0)).toBe("RPE <4");
    expect(formatSessionRpe(8.5)).toBe("RPE 8.5");
    expect(formatSessionRpe(null)).toBeNull();

    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;
    expect(shareCardFilename(card, false)).toBe("realm-breaker-20260417-checkin.png");
    expect(shareCardFilename(card, true)).toBe("realm-breaker-20260417-sticker.png");
  });

  it("提供 8 款自然中文打卡風格，名稱唯一且不含破折號與內部術語", () => {
    expect(SHARE_CARD_LAYOUTS.length).toBe(8);
    const ids = new Set(SHARE_CARD_LAYOUTS.map((l) => l.id));
    expect(ids.size).toBe(8);
    expect(ids.has(DEFAULT_SHARE_CARD_OPTIONS.layout)).toBe(true);
    for (const item of SHARE_CARD_LAYOUTS) {
      expect(item.label.length).toBeGreaterThanOrEqual(2);
      expect(item.label).not.toContain("參考圖");
      expect(item.label).not.toMatch(/[—–]/);
      expect(item.desc).not.toMatch(/[—–]/);
    }
  });
});
