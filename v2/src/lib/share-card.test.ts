import { describe, expect, it } from "vitest";
import { daySummary } from "@/lib/day-summary";
import { libraryFor, memoCompetitionKg } from "@/lib/exercise-library";
import { studentE1rm } from "@/lib/rpe-table";
import {
  DEFAULT_SHARE_CARD_OPTIONS,
  SHARE_CARD_LAYOUTS,
  activeVolumeStats,
  buildShareCardData,
  formatBestSet,
  formatDurationSeconds,
  formatE1rm,
  formatPrItem,
  formatPrList,
  formatSessionRpe,
  formatShareDate,
  formatTonnageKg,
  formatVsLastWeek,
  isMainLiftPrescription,
  shareCardFilename,
  tonnageHeadingLabel,
} from "@/lib/share-card";
import { pickVideoExportMime, resolveVideoExportSize } from "@/lib/share-card-video";
import type { Database } from "@/lib/types";

function makeBaseDb(): Database {
  return {
    users: [],
    coaches: [{ id: "c1", name: "教練" }],
    students: [{ id: "s1", coachId: "c1", name: "王小明", active: true, coachNote: "" }],
    days: [
      {
        id: "d-prev-d1",
        studentId: "s1",
        date: "2026-04-06",
        title: "下肢 容量",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-04-06T12:00:00Z",
      },
      {
        id: "d-prev-d3",
        studentId: "s1",
        date: "2026-04-10",
        title: "硬舉 強度",
        weekNo: 1,
        isD2: false,
        completedAt: "2026-04-10T12:00:00Z",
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
        id: "rx-prev-sq",
        dayId: "d-prev-d1",
        studentId: "s1",
        order: 0,
        exercise: "低槓深蹲",
        isMain: true,
        sets: 4,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 110,
        loadMaxKg: 120,
        plannedKg: 115,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-prev-dl",
        dayId: "d-prev-d3",
        studentId: "s1",
        order: 0,
        exercise: "硬舉",
        isMain: true,
        sets: 4,
        reps: 3,
        targetRpe: 8,
        loadMinKg: 145,
        loadMaxKg: 155,
        plannedKg: 150,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-prev-acc",
        dayId: "d-prev-d3",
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
        sets: 4,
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
      // 上週 D1 低槓深蹲 120 × 5 × 4 = 2400 kg
      { id: "sp-sq-1", prescriptionId: "rx-prev-sq", studentId: "s1", setNo: 1, isWorking: true, loadKg: 120, reps: 5, rpe: 8, note: "", at: "2026-04-06T11:00:00Z" },
      { id: "sp-sq-2", prescriptionId: "rx-prev-sq", studentId: "s1", setNo: 2, isWorking: true, loadKg: 120, reps: 5, rpe: 8, note: "", at: "2026-04-06T11:05:00Z" },
      { id: "sp-sq-3", prescriptionId: "rx-prev-sq", studentId: "s1", setNo: 3, isWorking: true, loadKg: 120, reps: 5, rpe: 8, note: "", at: "2026-04-06T11:10:00Z" },
      { id: "sp-sq-4", prescriptionId: "rx-prev-sq", studentId: "s1", setNo: 4, isWorking: true, loadKg: 120, reps: 5, rpe: 8.5, note: "", at: "2026-04-06T11:15:00Z" },
      // 上週 D3 硬舉 155 × 3 + 140 × 3 × 3 = 1725 kg（主項），RDL 95 × 8 × 3 = 2280 kg（整體 4005 kg）
      { id: "sp-dl-1", prescriptionId: "rx-prev-dl", studentId: "s1", setNo: 1, isWorking: true, loadKg: 155, reps: 3, rpe: 8, note: "", at: "2026-04-10T11:00:00Z" },
      { id: "sp-dl-2", prescriptionId: "rx-prev-dl", studentId: "s1", setNo: 2, isWorking: true, loadKg: 140, reps: 3, rpe: 7.5, note: "", at: "2026-04-10T11:08:00Z" },
      { id: "sp-dl-3", prescriptionId: "rx-prev-dl", studentId: "s1", setNo: 3, isWorking: true, loadKg: 140, reps: 3, rpe: 8, note: "", at: "2026-04-10T11:16:00Z" },
      { id: "sp-dl-4", prescriptionId: "rx-prev-dl", studentId: "s1", setNo: 4, isWorking: true, loadKg: 140, reps: 3, rpe: 8, note: "", at: "2026-04-10T11:24:00Z" },
      { id: "sp-acc-1", prescriptionId: "rx-prev-acc", studentId: "s1", setNo: 1, isWorking: true, loadKg: 95, reps: 8, rpe: 7.5, note: "", at: "2026-04-10T11:32:00Z" },
      { id: "sp-acc-2", prescriptionId: "rx-prev-acc", studentId: "s1", setNo: 2, isWorking: true, loadKg: 95, reps: 8, rpe: 8, note: "", at: "2026-04-10T11:38:00Z" },
      { id: "sp-acc-3", prescriptionId: "rx-prev-acc", studentId: "s1", setNo: 3, isWorking: true, loadKg: 95, reps: 8, rpe: 8, note: "", at: "2026-04-10T11:44:00Z" },
      // 本週 D3 熱身組（主項熱身 70*5 + 120*3 = 710 kg）
      { id: "set-w1", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 1, isWorking: false, loadKg: 70, reps: 5, rpe: 0, note: "", at: "2026-04-17T11:50:00Z" },
      { id: "set-w2", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 2, isWorking: false, loadKg: 120, reps: 3, rpe: 0, note: "", at: "2026-04-17T11:55:00Z" },
      // 本週 D3 正式組：硬舉 165*3 + 150*3*3 = 1845 kg（主項），RDL 100*8*4 = 3200 kg（整體 5045 kg）
      { id: "set-1", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 3, isWorking: true, loadKg: 165, reps: 3, rpe: 8.5, note: "", at: "2026-04-17T12:00:00Z" },
      { id: "set-2", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 4, isWorking: true, loadKg: 150, reps: 3, rpe: 7.5, note: "", at: "2026-04-17T12:12:00Z" },
      { id: "set-3", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 5, isWorking: true, loadKg: 150, reps: 3, rpe: 8, note: "", at: "2026-04-17T12:25:00Z" },
      { id: "set-4", prescriptionId: "rx-d3-dl", studentId: "s1", setNo: 6, isWorking: true, loadKg: 150, reps: 3, rpe: 8, note: "", at: "2026-04-17T12:38:00Z" },
      { id: "set-5", prescriptionId: "rx-d3-acc", studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 8, rpe: 7.5, note: "", at: "2026-04-17T12:52:00Z" },
      { id: "set-6", prescriptionId: "rx-d3-acc", studentId: "s1", setNo: 2, isWorking: true, loadKg: 100, reps: 8, rpe: 8, note: "", at: "2026-04-17T13:06:00Z" },
      { id: "set-7", prescriptionId: "rx-d3-acc", studentId: "s1", setNo: 3, isWorking: true, loadKg: 100, reps: 8, rpe: 8, note: "", at: "2026-04-17T13:18:00Z" },
      { id: "set-8", prescriptionId: "rx-d3-acc", studentId: "s1", setNo: 4, isWorking: true, loadKg: 100, reps: 8, rpe: 8.5, note: "", at: "2026-04-17T13:25:20Z" },
    ],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [{ id: "cyc1", studentId: "s1", name: "備賽週期", startWeek: "2026-04-06", weeks: 6 }],
    videos: [],
  };
}

describe("share-card data calculations", () => {
  it("計算整體與主項總噸位（含熱身與不含熱身），預設為整體口徑且與 daySummary 一致", () => {
    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;
    const summary = daySummary(db, "s1", "d3")!;

    expect(DEFAULT_SHARE_CARD_OPTIONS.volumeScope).toBe("all");
    expect(DEFAULT_SHARE_CARD_OPTIONS.showDuration).toBe(false);
    expect(DEFAULT_SHARE_CARD_OPTIONS.showVsLastWeek).toBe(true);
    expect(DEFAULT_SHARE_CARD_OPTIONS.showPrList).toBe(true);

    // 整體：5045（工作）、5755（含熱身）；主項（僅硬舉，不含 RDL）：1845（工作）、2555（含熱身）
    expect(card.tonnageWorkingKg).toBe(5045);
    expect(card.tonnageWorkingKg).toBe(summary.volumeKg);
    expect(card.tonnageWithWarmupKg).toBe(5755);
    expect(card.mainTonnageWorkingKg).toBe(1845);
    expect(card.mainTonnageWithWarmupKg).toBe(2555);

    expect(activeVolumeStats(card, false, "all")).toMatchObject({ tonnageKg: 5045, sets: 8, reps: 44 });
    expect(activeVolumeStats(card, true, "all")).toMatchObject({ tonnageKg: 5755, sets: 10, reps: 52 });
    expect(activeVolumeStats(card, false, "main")).toMatchObject({ tonnageKg: 1845, sets: 4, reps: 12 });
    expect(activeVolumeStats(card, true, "main")).toMatchObject({ tonnageKg: 2555, sets: 6, reps: 20 });

    expect(tonnageHeadingLabel("all", false)).toBe("總噸位");
    expect(tonnageHeadingLabel("all", true)).toBe("總噸位（含熱身）");
    expect(tonnageHeadingLabel("main", false)).toBe("主項總噸位");
    expect(tonnageHeadingLabel("main", true)).toBe("主項總噸位（含熱身）");
  });

  it("重用既有動作庫與 isMain 判定主項（含比賽變式、排除 RDL 與輔助項）", () => {
    const db = makeBaseDb();
    const toComp = memoCompetitionKg(libraryFor(db, "s1"));

    expect(isMainLiftPrescription(toComp, { exercise: "低槓深蹲", isMain: true })).toBe(true);
    expect(isMainLiftPrescription(toComp, { exercise: "高槓深蹲", isMain: false })).toBe(true);
    expect(isMainLiftPrescription(toComp, { exercise: "窄距臥推", isMain: false })).toBe(true);
    expect(isMainLiftPrescription(toComp, { exercise: "相撲硬舉", isMain: false })).toBe(true);
    // 輔助項與不追蹤動作不歸類為主項
    expect(isMainLiftPrescription(toComp, { exercise: "RDL", isMain: false })).toBe(false);
    expect(isMainLiftPrescription(toComp, { exercise: "羅馬尼亞硬舉", isMain: false })).toBe(false);
    expect(isMainLiftPrescription(toComp, { exercise: "腿推", isMain: false })).toBe(false);
    expect(isMainLiftPrescription(toComp, { exercise: "引體向上", isMain: false })).toBe(false);
  });

  it("比上週優先比對同訓練日，整體與主項各自使用同一口徑並正確處理負值", () => {
    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;

    // 整體：5045 vs 上週同訓練日 4005 -> +26%
    expect(card.vsLastWeek.allWorking).toEqual({
      deltaPct: Math.round(((5045 - 4005) / 4005) * 100),
      baselineKg: 4005,
      basis: "same_day",
    });
    expect(formatVsLastWeek(card.vsLastWeek.allWorking, "all")).toBe("比上週 +26%");

    // 主項：1845 vs 上週同訓練日主項 1725 -> +7%
    expect(card.vsLastWeek.mainWorking).toEqual({
      deltaPct: Math.round(((1845 - 1725) / 1725) * 100),
      baselineKg: 1725,
      basis: "same_day",
    });
    expect(formatVsLastWeek(card.vsLastWeek.mainWorking, "main")).toBe("主項比上週 +7%");

    // 測試負值誠實顯示（把本週主項改輕）
    for (const s of db.sets.filter((x) => x.prescriptionId === "rx-d3-dl" && x.isWorking)) {
      s.loadKg = 120;
    }
    const deloadCard = buildShareCardData(db, "s1", "d3")!;
    // 本週主項 120*3*4 = 1440 vs 上週 1725 -> -17%
    expect(deloadCard.vsLastWeek.mainWorking?.deltaPct).toBe(-17);
    expect(formatVsLastWeek(deloadCard.vsLastWeek.mainWorking, "main")).toBe("主項比上週 -17%");
  });

  it("上週無同訓練日時退回上週已完成訓練平均；完全無上週資料時回傳 null", () => {
    const db = makeBaseDb();
    // 把本週 d3 改名為「全身 補練」且移成 D4（上週只有 2 天，找不到同名也找不到同 D）
    db.days.push({
      id: "d4-extra",
      studentId: "s1",
      date: "2026-04-18",
      title: "全身 補練",
      weekNo: 2,
      isD2: false,
      completedAt: "2026-04-18T12:00:00Z",
    });
    db.prescriptions.push({
      id: "rx-d4-sq",
      dayId: "d4-extra",
      studentId: "s1",
      order: 0,
      exercise: "低槓深蹲",
      isMain: true,
      sets: 3,
      reps: 5,
      targetRpe: 8,
      loadMinKg: 120,
      loadMaxKg: 130,
      plannedKg: 125,
      volumeMode: "anchored",
      maxExtraSets: 0,
      note: "",
    });
    db.sets.push({
      id: "s-d4-1",
      prescriptionId: "rx-d4-sq",
      studentId: "s1",
      setNo: 1,
      isWorking: true,
      loadKg: 130,
      reps: 5,
      rpe: 8,
      note: "",
      at: "2026-04-18T11:00:00Z",
    });
    const avgCard = buildShareCardData(db, "s1", "d4-extra")!;
    // 上週已完成兩天：整體 (2400 + 4005)/2 = 3203；主項 (2400 + 1725)/2 = 2063
    expect(avgCard.vsLastWeek.allWorking?.basis).toBe("week_avg");
    expect(avgCard.vsLastWeek.allWorking?.baselineKg).toBe(3203);
    expect(avgCard.vsLastWeek.mainWorking?.basis).toBe("week_avg");
    expect(avgCard.vsLastWeek.mainWorking?.baselineKg).toBe(2063);

    // 上週第一天沒有更早一週資料 -> null
    const firstWeekCard = buildShareCardData(db, "s1", "d-prev-d1")!;
    expect(firstWeekCard.vsLastWeek.allWorking).toBeNull();
    expect(firstWeekCard.vsLastWeek.mainWorking).toBeNull();
    expect(formatVsLastWeek(null, "all")).toBeNull();
  });

  it("PR 清單涵蓋重量×次數 PR 與 e1RM PR，並支援多筆優雅截斷（最多 3 筆加等 N 項）", () => {
    const db = makeBaseDb();
    // 新增臥推過去紀錄（100 × 1 @10，e1RM = 100），今日做 90 × 5 @8（不是最重重量，但 e1RM > 100 -> e1RM PR）
    db.prescriptions.push(
      {
        id: "rx-prev-bp",
        dayId: "d-prev-d1",
        studentId: "s1",
        order: 1,
        exercise: "槓鈴臥推",
        isMain: true,
        sets: 1,
        reps: 1,
        targetRpe: 10,
        loadMinKg: 95,
        loadMaxKg: 105,
        plannedKg: 100,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
      {
        id: "rx-d3-bp",
        dayId: "d3",
        studentId: "s1",
        order: 2,
        exercise: "槓鈴臥推",
        isMain: true,
        sets: 1,
        reps: 5,
        targetRpe: 8,
        loadMinKg: 85,
        loadMaxKg: 95,
        plannedKg: 90,
        volumeMode: "anchored",
        maxExtraSets: 0,
        note: "",
      },
    );
    db.sets.push(
      { id: "sp-bp-1", prescriptionId: "rx-prev-bp", studentId: "s1", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 10, note: "", at: "2026-04-06T11:20:00Z" },
      // 95 × 5 @6.5 重量 < 100（不算重量 PR），但 RPE 低推算 e1RM > 114.9（創 e1RM PR！）
      { id: "sd3-bp-1", prescriptionId: "rx-d3-bp", studentId: "s1", setNo: 1, isWorking: true, loadKg: 95, reps: 5, rpe: 6.5, note: "", at: "2026-04-17T13:26:00Z" },
    );

    const card = buildShareCardData(db, "s1", "d3")!;
    // 硬舉 165×3、RDL 100×8 為重量 PR；槓鈴臥推為 e1RM PR
    expect(card.prItems.some((p) => p.kind === "weight" && p.exercise === "硬舉" && p.loadKg === 165 && p.reps === 3)).toBe(true);
    expect(card.prItems.some((p) => p.kind === "weight" && p.exercise === "RDL" && p.loadKg === 100 && p.reps === 8)).toBe(true);
    const bpPr = card.prItems.find((p) => p.exercise === "槓鈴臥推");
    expect(bpPr?.kind).toBe("e1rm");
    expect(formatPrItem(bpPr!)).toMatch(/^槓鈴臥推 e1RM PR \d+(\.\d)? kg$/);

    // 測試超過 3 筆截斷
    const list = formatPrList(
      [
        { kind: "weight", exercise: "低槓深蹲", loadKg: 180, reps: 3 },
        { kind: "e1rm", exercise: "臥推", e1rmKg: 112 },
        { kind: "weight", exercise: "硬舉", loadKg: 210, reps: 1 },
        { kind: "weight", exercise: "窄距臥推", loadKg: 95, reps: 5 },
        { kind: "weight", exercise: "RDL", loadKg: 120, reps: 8 },
      ],
      3,
    );
    expect(list.lines).toEqual(["低槓深蹲 PR 180 kg × 3", "臥推 e1RM PR 112 kg", "硬舉 PR 210 kg × 1"]);
    expect(list.overflowCount).toBe(2);
    expect(list.overflowLabel).toBe("等 2 項");
  });

  it("重用 studentE1rm 計算主項最佳組與估計 e1RM，並排除替代動作與 RPE 0", () => {
    const db = makeBaseDb();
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
    expect(card.bestMainSet).toEqual({ exercise: "硬舉", loadKg: 165, reps: 3, rpe: 8.5, e1rmKg: expectedE1rm });
    expect(card.estimatedE1rmKg).toBe(expectedE1rm);
    expect(formatBestSet(card.bestMainSet)).toBe("硬舉 165 kg × 3");

    db.sets.find((s) => s.id === "set-1")!.rpe = 0;
    const rpe0Card = buildShareCardData(db, "s1", "d3")!;
    expect(rpe0Card.bestMainSet?.e1rmKg).toBeNull();
    expect(rpe0Card.estimatedE1rmKg).toBe(studentE1rm(db, "s1").forExercise("硬舉", 150, 3, 7.5).e1rm);
  });

  it("處理缺少資料與邊界情境（無組數、RPE 0、找不到日期）", () => {
    const db = makeBaseDb();
    const emptyCard = buildShareCardData(db, "s1", "d1")!;
    expect(emptyCard.tonnageWorkingKg).toBe(0);
    expect(emptyCard.mainTonnageWorkingKg).toBe(0);
    expect(emptyCard.hasMainSets).toBe(false);
    expect(emptyCard.vsLastWeek.allWorking).toBeNull();
    expect(emptyCard.prItems).toEqual([]);
    expect(emptyCard.durationSeconds).toBeNull();

    db.days.find((d) => d.id === "d1")!.sessionRpe = 0;
    expect(formatSessionRpe(buildShareCardData(db, "s1", "d1")!.sessionRpe)).toBe("RPE <4");
    expect(buildShareCardData(db, "s1", "not-found")).toBeNull();
  });

  it("保留 7 款自然中文打卡風格（移除訓練票券），並正確選擇影片匯出格式與解析度", () => {
    expect(SHARE_CARD_LAYOUTS.length).toBe(7);
    const ids = new Set(SHARE_CARD_LAYOUTS.map((l) => l.id));
    expect(ids.size).toBe(7);
    expect(ids.has("ticket" as never)).toBe(false);
    expect(ids.has(DEFAULT_SHARE_CARD_OPTIONS.layout)).toBe(true);
    for (const item of SHARE_CARD_LAYOUTS) {
      expect(item.label).not.toContain("票券");
      expect(item.label).not.toMatch(/[—–]/);
      expect(item.desc).not.toMatch(/[—–]/);
    }

    // 影片格式與尺寸輔助函式：
    // 1. 明確支援 MP4 + AAC（Safari 18+、macOS / Windows Chrome）：選 MP4 + AAC
    expect(
      pickVideoExportMime(
        (m) => m === "video/mp4;codecs=avc1.42E01E,mp4a.40.2" || m.startsWith("video/webm"),
        { hasAudio: true },
      ),
    ).toBe("video/mp4;codecs=avc1.42E01E,mp4a.40.2");

    // 2. Chrome Linux / Android（不支援 mp4a，但 video/mp4 與 avc1,opus 回傳 true，且支援 WebM）：
    //    有音軌時改輸出 WebM（VP9 + Opus），絕不產出 MP4 + Opus
    expect(
      pickVideoExportMime(
        (m) =>
          m === "video/mp4" ||
          m === "video/mp4;codecs=avc1.42E01E" ||
          m === "video/mp4;codecs=avc1,opus" ||
          m === "video/webm;codecs=vp9,opus" ||
          m === "video/webm",
        { hasAudio: true },
      ),
    ).toBe("video/webm;codecs=vp9,opus");

    // 3. iOS Safari 17（不支援 WebM 與 avc1,opus，僅泛用 video/mp4 回傳 true，預設為 H.264 + AAC）：
    //    保留 MP4，不讓 iPhone 退回 WebM
    expect(
      pickVideoExportMime((m) => m === "video/mp4", { hasAudio: true }),
    ).toBe("video/mp4");

    // 4. Firefox（不支援 MP4，支援 WebM VP8 + Opus）
    expect(
      pickVideoExportMime((m) => m === "video/webm;codecs=vp8,opus" || m === "video/webm", { hasAudio: true }),
    ).toBe("video/webm;codecs=vp8,opus");

    // 5. 無音軌影片（hasAudio: false）：不需 AAC，優先 H.264 MP4
    expect(
      pickVideoExportMime(
        (m) => m === "video/mp4;codecs=avc1.42E01E" || m === "video/mp4" || m === "video/webm;codecs=vp9,opus",
        { hasAudio: false },
      ),
    ).toBe("video/mp4;codecs=avc1.42E01E");

    // 6. 僅支援 MP4 + Opus 且完全不支援 WebM 的極端環境：有音軌時拒絕輸出 MP4 + Opus
    expect(
      pickVideoExportMime((m) => m === "video/mp4" || m === "video/mp4;codecs=avc1,opus", { hasAudio: true }),
    ).toBeNull();

    expect(pickVideoExportMime(() => false)).toBeNull();
    expect(resolveVideoExportSize(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(resolveVideoExportSize(1920, 1080)).toEqual({ width: 1080, height: 1920 });
    expect(resolveVideoExportSize(720, 960)).toEqual({ width: 720, height: 1280 });

    // 基本格式化工具
    expect(formatTonnageKg(9480)).toBe("9,480 公斤");
    expect(formatDurationSeconds(85 * 60 + 20)).toBe("85分 20秒");
    expect(formatE1rm(192.5)).toBe("192.5 kg");
    expect(formatShareDate("2026-04-17")).toBe("2026/04/17");

    const db = makeBaseDb();
    const card = buildShareCardData(db, "s1", "d3")!;
    expect(shareCardFilename(card, false)).toBe("realm-breaker-20260417-checkin.png");
    expect(shareCardFilename(card, true)).toBe("realm-breaker-20260417-sticker.png");
    expect(shareCardFilename(card, false, "mp4")).toBe("realm-breaker-20260417-video.mp4");
    expect(shareCardFilename(card, false, "webm")).toBe("realm-breaker-20260417-video.webm");
  });
});
