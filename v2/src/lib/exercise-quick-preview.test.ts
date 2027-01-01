import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import {
  applyLivePrescriptionToSameDay,
  buildExerciseQuickPreview,
} from "@/lib/exercise-quick-preview";
import type { Cycle, Database, Day, Effort, Prescription, PrescriptionScheme, SetLog } from "@/lib/types";

function makeBaseDb(): Database {
  return {
    users: [],
    coaches: [{ id: "coach-1", name: "教練" }],
    students: [
      { id: "stu-1", coachId: "coach-1", name: "陳柏宇", active: true, coachNote: "" },
      { id: "stu-2", coachId: "coach-1", name: "林佳穎", active: true, coachNote: "" },
    ],
    days: [],
    prescriptions: [],
    sets: [],
    adjustments: [],
    readiness: [],
    threads: [],
    cycles: [],
    videos: [],
  };
}

function addDayWithRx(
  db: Database,
  opts: {
    id: string;
    studentId: string;
    date: string;
    weekNo: number;
    title?: string;
    skipped?: boolean;
    exercise: string;
    isMain?: boolean;
    sets?: number;
    reps?: number;
    effort?: Effort;
    targetRpe?: number;
    loadMinKg?: number;
    loadMaxKg?: number;
    plannedKg?: number;
    scheme?: PrescriptionScheme;
    topSetReps?: number;
    backoffPct?: number;
    backoffRpe?: number;
    logged?: {
      loadKg: number;
      reps: number;
      rpe: number;
      rpeSource?: "picked" | "default";
      isWorking?: boolean;
      substitute?: string;
      isTest?: boolean;
    }[];
  },
) {
  const day: Day = {
    id: `day-${opts.id}`,
    studentId: opts.studentId,
    date: opts.date,
    title: opts.title ?? "下肢力量",
    weekNo: opts.weekNo,
    isD2: false,
    skipped: opts.skipped,
  };
  const rx: Prescription = {
    id: `rx-${opts.id}`,
    dayId: day.id,
    studentId: opts.studentId,
    order: 1,
    exercise: opts.exercise,
    isMain: opts.isMain ?? true,
    sets: opts.sets ?? 4,
    reps: opts.reps ?? 5,
    targetRpe: opts.targetRpe ?? 8,
    effort: opts.effort ?? "rpe",
    loadMinKg: opts.loadMinKg ?? 140,
    loadMaxKg: opts.loadMaxKg ?? 150,
    plannedKg: opts.plannedKg ?? ((opts.loadMinKg ?? 140) + (opts.loadMaxKg ?? 150)) / 2,
    scheme: opts.scheme,
    topSetReps: opts.topSetReps,
    backoffPct: opts.backoffPct,
    backoffRpe: opts.backoffRpe,
    volumeMode: "anchored",
    maxExtraSets: 0,
    note: "控制下放節奏",
  };
  db.days.push(day);
  db.prescriptions.push(rx);
  (opts.logged ?? []).forEach((s, idx) => {
    const log: SetLog = {
      id: `set-${opts.id}-${idx + 1}`,
      prescriptionId: rx.id,
      studentId: opts.studentId,
      setNo: idx + 1,
      isWorking: s.isWorking ?? true,
      loadKg: s.loadKg,
      reps: s.reps,
      rpe: s.rpe,
      rpeSource: s.rpeSource ?? "picked",
      substitute: s.substitute,
      isTest: s.isTest,
      note: "",
      at: `${opts.date}T10:00:00.000Z`,
    };
    db.sets.push(log);
  });
}

describe("buildExerciseQuickPreview 教練長按動作摘要與雙線／逐週比較趨勢", () => {
  it("正確計算上週每一組、頂組重量與同組 RPE、總組數／總噸位比較、參考目標 RPE 與本週處方", () => {
    const db = makeBaseDb();
    const start = "2026-11-23"; // W1 週一
    const cycle: Cycle = {
      id: "cyc-1",
      studentId: "stu-1",
      name: "基礎力量期",
      startWeek: start,
      weeks: 12,
    };
    db.cycles.push(cycle);

    // W4（2026-12-14）：3 組正式組
    addDayWithRx(db, {
      id: "w4",
      studentId: "stu-1",
      date: addDays(start, 21),
      weekNo: 4,
      exercise: "低槓深蹲",
      targetRpe: 7.5,
      logged: [
        { loadKg: 60, reps: 5, rpe: 5, isWorking: false }, // 熱身組，不應列入
        { loadKg: 135, reps: 5, rpe: 7.5 },
        { loadKg: 140, reps: 5, rpe: 8 },
        { loadKg: 140, reps: 5, rpe: 8.5 }, // W4 頂組：140kg × 5 @8.5
      ],
    });

    // W5（2026-12-21，上週）：4 組正式組 + 1 組替代動作（不應列入）
    addDayWithRx(db, {
      id: "w5",
      studentId: "stu-1",
      date: addDays(start, 28),
      weekNo: 5,
      exercise: "低槓深蹲",
      targetRpe: 8,
      logged: [
        { loadKg: 60, reps: 5, rpe: 5, isWorking: false },
        { loadKg: 140, reps: 5, rpe: 7.5 },
        { loadKg: 145, reps: 5, rpe: 8 },
        { loadKg: 150, reps: 5, rpe: 8.5 }, // W5 頂組（最重）：150kg × 5 @8.5
        { loadKg: 142.5, reps: 5, rpe: 8 },
        { loadKg: 160, reps: 5, rpe: 9, substitute: "腿推" }, // 替代動作排除
      ],
    });

    // W6（2026-12-28，本週處方）
    addDayWithRx(db, {
      id: "w6",
      studentId: "stu-1",
      date: addDays(start, 35),
      weekNo: 6,
      exercise: "低槓深蹲",
      sets: 4,
      reps: 5,
      targetRpe: 8.5,
      loadMinKg: 145,
      loadMaxKg: 152.5,
      logged: [],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "低槓深蹲", {
      week: addDays(start, 35),
      today: "2026-12-30",
    });

    expect(res).not.toBeNull();
    expect(res!.lastWeekLabel).toBe("W5");
    expect(res!.prevWeekLabel).toBe("W4");
    expect(res!.currentWeekLabel).toBe("W6");

    // 上週 4 組正式組，workingSetNo 從 1 起算，第 3 組 150kg 標示為頂組
    expect(res!.lastWeekSets).toHaveLength(4);
    expect(res!.lastWeekSets.map((s) => s.workingSetNo)).toEqual([1, 2, 3, 4]);
    expect(res!.lastWeekSets.filter((s) => s.isTopSet)).toHaveLength(1);
    expect(res!.lastWeekSets[2].isTopSet).toBe(true);
    expect(res!.lastWeekSets[2].loadKg).toBe(150);

    // 上週頂組重量 × 同組 RPE 與前週比較
    expect(res!.lastWeekTop.loadKg).toBe(150);
    expect(res!.lastWeekTop.reps).toBe(5);
    expect(res!.lastWeekTop.rpe).toBe(8.5);
    expect(res!.lastWeekTop.prevLoadKg).toBe(140);
    expect(res!.lastWeekTop.prevRpe).toBe(8.5);
    expect(res!.lastWeekTop.loadDeltaKg).toBe(10);
    expect(res!.lastWeekTop.rpeDelta).toBe(0);
    expect(res!.lastWeekTop.targetRpe).toBe(8);

    // 總組數與總噸位比較：W5 = 4 組 / 2887.5 -> 2888 kg；W4 = 3 組 / 2075 kg
    expect(res!.lastWeekTotals.sets).toBe(4);
    expect(res!.lastWeekTotals.prevSets).toBe(3);
    expect(res!.lastWeekTotals.setsDelta).toBe(1);
    expect(res!.lastWeekTotals.tonnageKg).toBe(2888);
    expect(res!.lastWeekTotals.prevTonnageKg).toBe(2075);
    expect(res!.lastWeekTotals.tonnageDeltaKg).toBe(813);
    expect(res!.lastWeekTotals.tonnageDeltaPct).toBeCloseTo(39.2, 1);

    // 趨勢點標記 isPrevWeek / isLastWeek / isCurrent，且參考目標 RPE 優先用本週處方 8.5
    expect(res!.trend.referenceTargetRpe).toBe(8.5);
    expect(res!.trend.points[3].isPrevWeek).toBe(true);
    expect(res!.trend.points[3].sets).toBe(3);
    expect(res!.trend.points[3].tonnageKg).toBe(2075);
    expect(res!.trend.points[4].isLastWeek).toBe(true);
    expect(res!.trend.points[4].topKg).toBe(150);
    expect(res!.trend.points[4].topRpe).toBe(8.5);
    expect(res!.trend.points[4].sets).toBe(4);
    expect(res!.trend.points[4].tonnageKg).toBe(2888);
    expect(res!.trend.points[5].isCurrent).toBe(true);
    expect(res!.trend.points[5].sets).toBeNull();
    expect(res!.trend.points[5].tonnageKg).toBeNull();

    // 次要參考 e1RM
    expect(res!.bestE1rm.value).not.toBeNull();
    expect(res!.bestE1rm.weekLabel).toBe("W5");

    // 本週處方
    expect(res!.currentPrescriptions).toHaveLength(1);
    expect(res!.currentPrescriptions[0].loadMinKg).toBe(145);
    expect(res!.currentPrescriptions[0].loadMaxKg).toBe(152.5);
  });

  it("RPE 0 或未選擇 RPE（default）不畫成錯誤數據，且頂組 RPE 嚴格對應同一組重量（絕不借用他組）", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({
      id: "cyc-rpe",
      studentId: "stu-1",
      name: "力量週期",
      startWeek: start,
      weeks: 6,
    });

    // W1：頂組 150kg 的 RPE 為 0，另一組較輕 140kg 有選 @8 -> topKg=150，topRpe 必須為 null（不可誤借 8，也不可為 0）
    addDayWithRx(db, {
      id: "rpe-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "低槓深蹲",
      logged: [
        { loadKg: 140, reps: 5, rpe: 8, rpeSource: "picked" },
        { loadKg: 150, reps: 5, rpe: 0, rpeSource: "picked" },
      ],
    });

    // W2：頂組 152.5kg 的 RPE 是 default（學員未點選）-> topKg=152.5，topRpe 必須為 null
    addDayWithRx(db, {
      id: "rpe-w2",
      studentId: "stu-1",
      date: addDays(start, 7),
      weekNo: 2,
      exercise: "低槓深蹲",
      logged: [
        { loadKg: 142.5, reps: 5, rpe: 7.5, rpeSource: "picked" },
        { loadKg: 152.5, reps: 5, rpe: 8, rpeSource: "default" },
      ],
    });

    // W3（上週）：兩組同為 155kg × 5，一組未選 RPE（0）、一組點選 @8.5 -> 優先取同一重量的有效組（155kg @8.5）
    addDayWithRx(db, {
      id: "rpe-w3",
      studentId: "stu-1",
      date: addDays(start, 14),
      weekNo: 3,
      exercise: "低槓深蹲",
      logged: [
        { loadKg: 155, reps: 5, rpe: 0, rpeSource: "picked" },
        { loadKg: 155, reps: 5, rpe: 8.5, rpeSource: "picked" },
      ],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "低槓深蹲", {
      week: addDays(start, 21), // 檢視 W4
      today: addDays(start, 21),
    });

    expect(res).not.toBeNull();
    // W1: 頂組 150kg，但 RPE 0 -> topRpe 為 null
    expect(res!.trend.points[0].topKg).toBe(150);
    expect(res!.trend.points[0].topRpe).toBeNull();
    // W2: 頂組 152.5kg，但 rpeSource=default -> topRpe 為 null
    expect(res!.trend.points[1].topKg).toBe(152.5);
    expect(res!.trend.points[1].topRpe).toBeNull();
    // W3: 同重量同次數時選出有有效 RPE 的那一組
    expect(res!.trend.points[2].topKg).toBe(155);
    expect(res!.trend.points[2].topRpe).toBe(8.5);
    expect(res!.lastWeekTop.loadKg).toBe(155);
    expect(res!.lastWeekTop.rpe).toBe(8.5);
    expect(res!.lastWeekTop.prevRpe).toBeNull();
    expect(res!.lastWeekTop.rpeDelta).toBeNull();
  });

  it("目前訓練週期趨勢圖涵蓋整個週期（如 W1 到 W16，不限 8 至 12 週），未完成與中間缺漏週次全部數值皆為 null 留白，且不包含舊週期", () => {
    const db = makeBaseDb();
    // 舊週期（不應混入目前週期趨勢圖）
    const oldStart = "2026-08-03";
    db.cycles.push({
      id: "cyc-old",
      studentId: "stu-1",
      name: "上一輪準備期",
      startWeek: oldStart,
      weeks: 8,
    });
    addDayWithRx(db, {
      id: "old-w1",
      studentId: "stu-1",
      date: oldStart,
      weekNo: 1,
      exercise: "競技臥推",
      logged: [{ loadKg: 80, reps: 5, rpe: 8 }],
    });

    // 目前 16 週週期：W1、W2、W4 完成；W3 跳過（無紀錄）；W5 到 W16 為已規劃但尚未完成的未來週次
    const curStart = "2026-11-23";
    db.cycles.push({
      id: "cyc-cur",
      studentId: "stu-1",
      name: "16 週比賽準備期",
      startWeek: curStart,
      weeks: 16,
    });

    for (let w = 1; w <= 16; w++) {
      const date = addDays(curStart, (w - 1) * 7);
      const completed = w === 1 || w === 2 || w === 4;
      addDayWithRx(db, {
        id: `cur-w${w}`,
        studentId: "stu-1",
        date,
        weekNo: w,
        exercise: "競技臥推",
        logged: completed ? [{ loadKg: 95 + w * 2.5, reps: 5, rpe: 8 }] : [],
      });
    }

    const res = buildExerciseQuickPreview(db, "stu-1", "競技臥推", {
      week: addDays(curStart, 4 * 7), // 正在看 W5
      today: addDays(curStart, 4 * 7 + 1),
    });

    expect(res).not.toBeNull();
    expect(res!.trend.mode).toBe("cycle");
    // 涵蓋全部 16 週 W1..W16，不被截斷在 8 或 12 週，也不含舊週期
    expect(res!.trend.points).toHaveLength(16);
    expect(res!.trend.points.map((p) => p.label)).toEqual(
      Array.from({ length: 16 }, (_, i) => `W${i + 1}`),
    );
    expect(res!.trend.completedWeeks).toBe(3);
    expect(res!.trend.plannedWeeks).toBe(16);

    // W1、W2、W4 有數值
    expect(res!.trend.points[0].hasData).toBe(true);
    expect(res!.trend.points[0].topKg).toBe(97.5);
    expect(res!.trend.points[0].topRpe).toBe(8);
    expect(res!.trend.points[0].sets).toBe(1);
    expect(res!.trend.points[0].tonnageKg).toBe(488);
    expect(res!.trend.points[1].hasData).toBe(true);
    expect(res!.trend.points[3].hasData).toBe(true);
    expect(res!.trend.points[3].isLastWeek).toBe(true);

    // W3（中間未完成週次）與 W5..W16（尚未完成計畫週次）必須為 null，絕對不能畫成 0
    const blankIndices = [2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    for (const idx of blankIndices) {
      const pt = res!.trend.points[idx];
      expect(pt.hasData).toBe(false);
      expect(pt.e1rm).toBeNull();
      expect(pt.topKg).toBeNull();
      expect(pt.topRpe).toBeNull();
      expect(pt.sets).toBeNull();
      expect(pt.tonnageKg).toBeNull();
      expect(pt.hasPlan).toBe(true);
    }
  });

  it("學員沒有定義週期時，退回顯示所有可用的週次（不限 8 至 12 週）", () => {
    const db = makeBaseDb();
    // 完全不建立 cycle，建立 14 週的傳統硬舉資料（其中第 14 週僅排課未完成）
    const firstMonday = "2026-09-07";
    for (let i = 0; i < 14; i++) {
      const date = addDays(firstMonday, i * 7);
      addDayWithRx(db, {
        id: `nc-${i + 1}`,
        studentId: "stu-1",
        date,
        weekNo: i + 1,
        exercise: "傳統硬舉",
        logged: i < 13 ? [{ loadKg: 160 + i * 2.5, reps: 5, rpe: 8 }] : [],
      });
    }

    const res = buildExerciseQuickPreview(db, "stu-1", "傳統硬舉", {
      week: addDays(firstMonday, 13 * 7),
      today: addDays(firstMonday, 13 * 7 + 1),
    });

    expect(res).not.toBeNull();
    expect(res!.cycle).toBeNull();
    expect(res!.trend.mode).toBe("all-available");
    expect(res!.trend.points).toHaveLength(14);
    expect(res!.trend.completedWeeks).toBe(13);
    expect(res!.trend.points[0].topKg).toBe(160);
    expect(res!.trend.points[12].topKg).toBe(190);
    expect(res!.trend.points[12].isLastWeek).toBe(true);
    // 第 14 週尚未完成，留白為 null
    expect(res!.trend.points[13].hasData).toBe(false);
    expect(res!.trend.points[13].e1rm).toBeNull();
    expect(res!.trend.points[13].topKg).toBeNull();
    expect(res!.trend.points[13].topRpe).toBeNull();
    expect(res!.trend.points[13].sets).toBeNull();
    expect(res!.trend.points[13].tonnageKg).toBeNull();
  });

  it("非 RPE 制（如 MRS）輔助項不產生假 RPE 線與目標 RPE 參考線", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({ id: "cyc-mrs", studentId: "stu-1", name: "基礎力量期", startWeek: start, weeks: 4 });
    addDayWithRx(db, {
      id: "mrs-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "滑輪下拉",
      isMain: false,
      effort: "mrs",
      targetRpe: 0,
      logged: [{ loadKg: 55, reps: 12, rpe: 10 }],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "滑輪下拉", {
      week: addDays(start, 7),
      today: addDays(start, 7),
    });

    expect(res).not.toBeNull();
    expect(res!.trend.referenceTargetRpe).toBeNull();
    expect(res!.trend.points[0].topKg).toBe(55);
    expect(res!.trend.points[0].topRpe).toBeNull();
    expect(res!.trend.points[0].sets).toBe(1);
    expect(res!.trend.points[0].tonnageKg).toBe(660);
  });

  it("完全沒有歷史紀錄時回傳清楚的空狀態，但仍保留本週處方供對照", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({ id: "cyc-1", studentId: "stu-1", name: "基礎力量期", startWeek: start, weeks: 8 });
    addDayWithRx(db, {
      id: "empty-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "SSB 深蹲",
      isMain: true,
      sets: 3,
      reps: 6,
      targetRpe: 7.5,
      loadMinKg: 100,
      loadMaxKg: 110,
      logged: [],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "SSB 深蹲", {
      week: start,
      today: start,
    });

    expect(res).not.toBeNull();
    expect(res!.hasAnyHistory).toBe(false);
    expect(res!.lastWeekSets).toEqual([]);
    expect(res!.lastWeekTop.loadKg).toBeNull();
    expect(res!.lastWeekTop.rpe).toBeNull();
    expect(res!.bestE1rm.value).toBeNull();
    expect(res!.trend.completedWeeks).toBe(0);
    expect(res!.trend.referenceTargetRpe).toBe(7.5);
    expect(res!.currentPrescriptions).toHaveLength(1);
    expect(res!.currentPrescriptions[0].sets).toBe(3);
  });

  it("嚴格隔離學員資料：只顯示目前選中學員，絕不混入其他學員的紀錄", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({ id: "cyc-1", studentId: "stu-1", name: "A 週期", startWeek: start, weeks: 6 });
    db.cycles.push({ id: "cyc-2", studentId: "stu-2", name: "B 週期", startWeek: start, weeks: 10 });

    addDayWithRx(db, {
      id: "s1-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "高槓深蹲",
      logged: [{ loadKg: 110, reps: 5, rpe: 8 }],
    });
    addDayWithRx(db, {
      id: "s2-w1",
      studentId: "stu-2",
      date: start,
      weekNo: 1,
      exercise: "高槓深蹲",
      logged: [{ loadKg: 210, reps: 5, rpe: 8 }],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "高槓深蹲", {
      week: addDays(start, 7),
      today: addDays(start, 7),
    });

    expect(res).not.toBeNull();
    expect(res!.studentId).toBe("stu-1");
    expect(res!.cycle?.weeks).toBe(6);
    expect(res!.lastWeekSets).toHaveLength(1);
    expect(res!.lastWeekSets[0].loadKg).toBe(110);
  });

  it("指定第 Wk 週 Dn 開啟時，嚴格依訓練日序（day index）逐組比較上週同日實做與本週處方，並附前週同日參考與草稿覆寫", () => {
    const db = makeBaseDb();
    const start = "2026-11-23"; // W1
    db.cycles.push({
      id: "cyc-same",
      studentId: "stu-1",
      name: "基礎力量期",
      startWeek: start,
      weeks: 8,
    });

    // W4（前週參考）：D1 低槓深蹲（重日）、D2 競技臥推、D3 低槓深蹲（輕技術日）
    addDayWithRx(db, {
      id: "w4-d1",
      studentId: "stu-1",
      date: addDays(start, 21),
      weekNo: 4,
      title: "下肢容量",
      exercise: "低槓深蹲",
      targetRpe: 7.5,
      logged: [
        { loadKg: 60, reps: 5, rpe: 5, isWorking: false }, // 熱身排除
        { loadKg: 130, reps: 5, rpe: 7 },
        { loadKg: 135, reps: 5, rpe: 7.5 },
        { loadKg: 135, reps: 5, rpe: 8 },
      ],
    });
    addDayWithRx(db, {
      id: "w4-d2",
      studentId: "stu-1",
      date: addDays(start, 22),
      weekNo: 4,
      title: "上肢推",
      exercise: "競技臥推",
      logged: [{ loadKg: 95, reps: 5, rpe: 8 }],
    });
    addDayWithRx(db, {
      id: "w4-d3",
      studentId: "stu-1",
      date: addDays(start, 24),
      weekNo: 4,
      title: "下肢技術",
      exercise: "低槓深蹲",
      logged: [{ loadKg: 110, reps: 3, rpe: 6 }],
    });

    // W5（上週）：D1 低槓深蹲 3 組、D2 競技臥推、D3 低槓深蹲（絕不能混到 D1）
    addDayWithRx(db, {
      id: "w5-d1",
      studentId: "stu-1",
      date: addDays(start, 28),
      weekNo: 5,
      title: "下肢容量",
      exercise: "低槓深蹲",
      targetRpe: 7.5,
      logged: [
        { loadKg: 70, reps: 5, rpe: 5, isWorking: false }, // 熱身排除
        { loadKg: 140, reps: 5, rpe: 7 },
        { loadKg: 145, reps: 5, rpe: 7.5 },
        { loadKg: 145, reps: 5, rpe: 8.5 },
      ],
    });
    addDayWithRx(db, {
      id: "w5-d2",
      studentId: "stu-1",
      date: addDays(start, 29),
      weekNo: 5,
      title: "上肢推",
      exercise: "競技臥推",
      logged: [{ loadKg: 97.5, reps: 5, rpe: 8 }],
    });
    addDayWithRx(db, {
      id: "w5-d3",
      studentId: "stu-1",
      date: addDays(start, 31),
      weekNo: 5,
      title: "下肢技術",
      exercise: "低槓深蹲",
      logged: [{ loadKg: 115, reps: 3, rpe: 6.5 }],
    });

    // W6（本週排課）：D1 低槓深蹲 4×5 @8，重量區間 145 至 155 kg（中點 150 kg）
    const w6Date = addDays(start, 35);
    addDayWithRx(db, {
      id: "w6-d1",
      studentId: "stu-1",
      date: w6Date,
      weekNo: 6,
      title: "下肢容量",
      exercise: "低槓深蹲",
      sets: 4,
      reps: 5,
      targetRpe: 8,
      loadMinKg: 145,
      loadMaxKg: 155,
      plannedKg: 150,
      logged: [],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "低槓深蹲", {
      week: w6Date,
      dayNo: 1,
      dayDate: w6Date,
      today: w6Date,
    });

    expect(res).not.toBeNull();
    const cmp = res!.sameDayComparison!;
    expect(cmp.mode).toBe("plan-day");
    expect(cmp.dayNo).toBe(1);
    expect(cmp.title).toBe("W5 D1 實做 vs W6 D1 處方");
    expect(cmp.loadDeltaFormula).toBe("W6 D1 處方中點 − W5 D1 實做");
    expect(cmp.rpeDeltaFormula).toBe("W6 D1 目標 RPE − W5 D1 實做");
    expect(cmp.isDraftPrescription).toBe(false);

    // 確認僅取 W5 D1 的 3 組（不含熱身、不含 W5 D3 的 115kg），參考日為 W4 D1
    expect(cmp.primaryDay.dayLabel).toBe("W5 D1");
    expect(cmp.primaryDay.sets.map((s) => s.loadKg)).toEqual([140, 145, 145]);
    expect(cmp.refDay?.dayLabel).toBe("W4 D1");
    expect(cmp.refDay?.sets.map((s) => s.loadKg)).toEqual([130, 135, 135]);

    // 逐組比較：本週 4 組對照上週 3 組，第 4 組標示缺少而非畫成 0
    expect(cmp.sets).toHaveLength(4);
    expect(cmp.sets[0].loadDeltaKg).toBe(10); // 150 - 140
    expect(cmp.sets[0].rpeDelta).toBe(1); // 8 - 7
    expect(cmp.sets[1].loadDeltaKg).toBe(5); // 150 - 145
    expect(cmp.sets[1].rpeDelta).toBe(0.5); // 8 - 7.5
    expect(cmp.sets[2].loadDeltaKg).toBe(5); // 150 - 145
    expect(cmp.sets[2].rpeDelta).toBe(-0.5); // 8 - 8.5
    expect(cmp.sets[3].primary).toBeNull();
    expect(cmp.sets[3].targetRx?.plannedKg).toBe(150);
    expect(cmp.sets[3].loadDeltaKg).toBeNull();
    expect(cmp.sets[3].missingNote).toBe("W5 D1 無第 4 組");

    // 排課頁草稿 +2.5 kg 微調即時覆寫到同日比較圖
    const withDraft = applyLivePrescriptionToSameDay(cmp, {
      dayNo: 1,
      date: w6Date,
      dayTitle: "下肢容量",
      isMain: true,
      sets: 4,
      reps: 5,
      effort: "rpe",
      targetRpe: 8,
      loadMinKg: 147.5,
      loadMaxKg: 157.5,
      plannedKg: 152.5,
      note: "",
    });
    expect(withDraft?.isDraftPrescription).toBe(true);
    expect(withDraft?.sets[0].loadDeltaKg).toBe(12.5); // 152.5 - 140
    expect(withDraft?.sets[1].loadDeltaKg).toBe(7.5); // 152.5 - 145
  });

  it("未指定訓練日時（如學員頁主項列），退回最近一次有紀錄的訓練日並與前一週同一訓練日比較", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({
      id: "cyc-fb",
      studentId: "stu-1",
      name: "力量週期",
      startWeek: start,
      weeks: 8,
    });

    // W4 D1 & D2
    addDayWithRx(db, {
      id: "fb-w4-d1",
      studentId: "stu-1",
      date: addDays(start, 21),
      weekNo: 4,
      exercise: "低槓深蹲",
      logged: [{ loadKg: 130, reps: 5, rpe: 7 }],
    });
    addDayWithRx(db, {
      id: "fb-w4-d2",
      studentId: "stu-1",
      date: addDays(start, 22),
      weekNo: 4,
      exercise: "競技臥推",
      logged: [
        { loadKg: 90, reps: 5, rpe: 7 },
        { loadKg: 92.5, reps: 5, rpe: 7.5 },
      ],
    });

    // W5 D1 & D2（D2 有 3 組競技臥推）
    addDayWithRx(db, {
      id: "fb-w5-d1",
      studentId: "stu-1",
      date: addDays(start, 28),
      weekNo: 5,
      exercise: "低槓深蹲",
      logged: [{ loadKg: 135, reps: 5, rpe: 7.5 }],
    });
    addDayWithRx(db, {
      id: "fb-w5-d2",
      studentId: "stu-1",
      date: addDays(start, 29),
      weekNo: 5,
      exercise: "競技臥推",
      targetRpe: 7.5,
      logged: [
        { loadKg: 92.5, reps: 5, rpe: 7 },
        { loadKg: 95, reps: 5, rpe: 7.5 },
        { loadKg: 95, reps: 5, rpe: 8 },
      ],
    });

    // W6 D1 & D2（最近一次有紀錄的是 W6 D2，只完成 2 組）
    addDayWithRx(db, {
      id: "fb-w6-d1",
      studentId: "stu-1",
      date: addDays(start, 35),
      weekNo: 6,
      exercise: "低槓深蹲",
      logged: [{ loadKg: 140, reps: 5, rpe: 8 }],
    });
    addDayWithRx(db, {
      id: "fb-w6-d2",
      studentId: "stu-1",
      date: addDays(start, 36),
      weekNo: 6,
      exercise: "競技臥推",
      targetRpe: 8,
      logged: [
        { loadKg: 97.5, reps: 5, rpe: 7.5 },
        { loadKg: 100, reps: 5, rpe: 8 },
      ],
    });

    // 不傳 dayNo 與 dayDate
    const res = buildExerciseQuickPreview(db, "stu-1", "競技臥推", {
      week: addDays(start, 42), // 檢視 W7（尚未訓練）
      today: addDays(start, 42),
    });

    expect(res).not.toBeNull();
    const cmp = res!.sameDayComparison!;
    expect(cmp.mode).toBe("latest-day");
    expect(cmp.dayNo).toBe(2);
    expect(cmp.title).toBe("W6 D2 vs W5 D2");
    expect(cmp.loadDeltaFormula).toBe("W6 D2 − W5 D2");
    expect(cmp.primaryDay.dayLabel).toBe("W6 D2");
    expect(cmp.compareDay?.dayLabel).toBe("W5 D2");
    expect(cmp.refDay?.dayLabel).toBe("W4 D2");

    expect(cmp.sets).toHaveLength(3);
    expect(cmp.sets[0].loadDeltaKg).toBe(5); // 97.5 - 92.5
    expect(cmp.sets[0].rpeDelta).toBe(0.5); // 7.5 - 7
    expect(cmp.sets[1].loadDeltaKg).toBe(5); // 100 - 95
    expect(cmp.sets[1].rpeDelta).toBe(0.5); // 8 - 7.5
    expect(cmp.sets[2].primary).toBeNull();
    expect(cmp.sets[2].compare?.loadKg).toBe(95);
    expect(cmp.sets[2].loadDeltaKg).toBeNull();
    expect(cmp.sets[2].missingNote).toBe("W6 D2 無第 3 組");

    // 三項數據範圍同步標明為 W6 D2
    expect(res!.keyMetrics.scopeLabel).toBe("W6 D2");
  });

  it("妥善處理缺少訓練日、這天沒練與替代動作：顯示清楚說明、不報錯也不畫成 0", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({
      id: "cyc-miss",
      studentId: "stu-1",
      name: "基礎力量期",
      startWeek: start,
      weeks: 6,
    });

    // W1 有完整紀錄，讓 hasAnyHistory = true
    addDayWithRx(db, {
      id: "m-w1-d1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "低槓深蹲",
      logged: [{ loadKg: 130, reps: 5, rpe: 7.5 }],
    });

    // W2 只有 D1（改做替代動作「腿推」）、D2（這天沒練），完全沒有 D3
    addDayWithRx(db, {
      id: "m-w2-d1",
      studentId: "stu-1",
      date: addDays(start, 7),
      weekNo: 2,
      exercise: "低槓深蹲",
      logged: [
        { loadKg: 180, reps: 8, rpe: 8, substitute: "腿推" },
        { loadKg: 180, reps: 8, rpe: 8.5, substitute: "腿推" },
      ],
    });
    addDayWithRx(db, {
      id: "m-w2-d2",
      studentId: "stu-1",
      date: addDays(start, 8),
      weekNo: 2,
      skipped: true,
      exercise: "傳統硬舉",
      logged: [],
    });

    // W3 排了 D1、D2、D3
    const w3d1 = addDays(start, 14);
    const w3d2 = addDays(start, 15);
    const w3d3 = addDays(start, 16);
    addDayWithRx(db, {
      id: "m-w3-d1",
      studentId: "stu-1",
      date: w3d1,
      weekNo: 3,
      exercise: "低槓深蹲",
      sets: 3,
      reps: 5,
      targetRpe: 8,
      loadMinKg: 135,
      loadMaxKg: 145,
      logged: [],
    });
    addDayWithRx(db, {
      id: "m-w3-d2",
      studentId: "stu-1",
      date: w3d2,
      weekNo: 3,
      exercise: "傳統硬舉",
      sets: 3,
      reps: 3,
      targetRpe: 8,
      loadMinKg: 160,
      loadMaxKg: 170,
      logged: [],
    });
    addDayWithRx(db, {
      id: "m-w3-d3",
      studentId: "stu-1",
      date: w3d3,
      weekNo: 3,
      exercise: "低槓深蹲",
      sets: 3,
      reps: 5,
      targetRpe: 7.5,
      loadMinKg: 120,
      loadMaxKg: 130,
      logged: [],
    });

    // 情境 A：上週 W2 D1 全程改做替代動作「腿推」
    const subRes = buildExerciseQuickPreview(db, "stu-1", "低槓深蹲", {
      week: w3d1,
      dayNo: 1,
      dayDate: w3d1,
      today: w3d1,
    });
    expect(subRes!.sameDayComparison!.primaryDay.status).toBe("substituted");
    expect(subRes!.sameDayComparison!.primaryDay.substituteNames).toEqual(["腿推"]);
    expect(subRes!.sameDayComparison!.primaryDay.sets).toEqual([]);
    expect(subRes!.sameDayComparison!.notices[0]).toContain("改做替代動作（腿推）");
    expect(subRes!.sameDayComparison!.sets.every((r) => r.primary === null && r.loadDeltaKg === null)).toBe(true);

    // 情境 B：上週 W2 缺少 D3 訓練日
    const missingRes = buildExerciseQuickPreview(db, "stu-1", "低槓深蹲", {
      week: w3d1,
      dayNo: 3,
      dayDate: w3d3,
      today: w3d1,
    });
    expect(missingRes!.sameDayComparison!.primaryDay.status).toBe("missing-day");
    expect(missingRes!.sameDayComparison!.notices[0]).toContain("W2 缺少 D3 訓練日");
    expect(missingRes!.sameDayComparison!.sets).toHaveLength(3);
    expect(missingRes!.sameDayComparison!.sets.every((r) => r.primary === null)).toBe(true);

    // 情境 C：上週 W2 D2 標記為這天沒練
    const skippedRes = buildExerciseQuickPreview(db, "stu-1", "傳統硬舉", {
      week: w3d1,
      dayNo: 2,
      dayDate: w3d2,
      today: w3d1,
    });
    expect(skippedRes!.sameDayComparison!.primaryDay.status).toBe("skipped-day");
    expect(skippedRes!.sameDayComparison!.notices[0]).toContain("標記為這天沒練");
  });

  it("精確計算三項關鍵數據：相對強度（明示基準）、RPE 偏差（含 Top set 回拉與排除 0/default）、平均重量（總噸位除以總次數）", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({
      id: "cyc-m",
      studentId: "stu-1",
      name: "力量尖峰期",
      startWeek: start,
      weeks: 6,
    });

    // W1 D1：Top set 1×160 @8.5（目標 8）＋ 回拉 3×5 @7.5（目標 7.5），其中第 4 組為 default RPE 不計入平均偏差
    addDayWithRx(db, {
      id: "km-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "傳統硬舉",
      scheme: "topset",
      sets: 4,
      topSetReps: 1,
      reps: 5,
      targetRpe: 8,
      backoffPct: 85,
      backoffRpe: 7.5,
      loadMinKg: 155,
      loadMaxKg: 165,
      logged: [
        { loadKg: 100, reps: 3, rpe: 5, isWorking: false }, // 熱身排除
        { loadKg: 160, reps: 1, rpe: 8.5, rpeSource: "picked" }, // Top set: 偏差 +0.5
        { loadKg: 135, reps: 5, rpe: 7, rpeSource: "picked" }, // Backoff: 偏差 -0.5
        { loadKg: 135, reps: 5, rpe: 8, rpeSource: "picked" }, // Backoff: 偏差 +0.5
        { loadKg: 135, reps: 5, rpe: 7.5, rpeSource: "default" }, // 未點選 RPE，偏差為 null
      ],
    });

    const w2Date = addDays(start, 7);
    addDayWithRx(db, {
      id: "km-w2",
      studentId: "stu-1",
      date: w2Date,
      weekNo: 2,
      exercise: "傳統硬舉",
      scheme: "topset",
      sets: 4,
      topSetReps: 1,
      reps: 5,
      targetRpe: 8,
      backoffPct: 85,
      backoffRpe: 7.5,
      loadMinKg: 160,
      loadMaxKg: 170,
      logged: [],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "傳統硬舉", {
      week: w2Date,
      dayNo: 1,
      dayDate: w2Date,
      today: w2Date,
    });

    expect(res).not.toBeNull();
    const km = res!.keyMetrics;
    expect(km.scopeLabel).toBe("W1 D1");

    // 1. 平均重量 = 總噸位 (160*1 + 135*5*3 = 2185) ÷ 總次數 (1 + 15 = 16) = 136.5625 -> 136.6 kg
    expect(km.averageWeight.tonnageKg).toBe(2185);
    expect(km.averageWeight.totalReps).toBe(16);
    expect(km.averageWeight.avgKg).toBe(136.6);

    // 2. RPE 偏差（實際 − 目標）：#1 +0.5、#2 -0.5、#3 +0.5、#4 null -> 平均 (+0.5 - 0.5 + 0.5) / 3 = +0.2
    expect(km.rpeDeviation.validSets).toBe(3);
    expect(km.rpeDeviation.perSet.map((x) => x.deviation)).toEqual([0.5, -0.5, 0.5, null]);
    expect(km.rpeDeviation.avg).toBe(0.2);

    // 3. 相對強度：明確標示基準為「本週期最佳估計 1RM」，且 avgPct / topPct 依平均與頂組精確計算
    expect(km.relativeIntensity.basisLabel).toBe("本週期最佳估計 1RM");
    expect(km.relativeIntensity.reference1rmKg).not.toBeNull();
    const ref1rm = km.relativeIntensity.reference1rmKg!;
    expect(km.relativeIntensity.avgPct).toBeCloseTo((2185 / 16 / ref1rm) * 100, 1);
    expect(km.relativeIntensity.topPct).toBeCloseTo((160 / ref1rm) * 100, 1);
  });

  it("無有效 RPE 可推算 e1RM 時，相對強度退回手動最佳 1RM 並明確標示計算基準", () => {
    const db = makeBaseDb();
    const start = "2026-11-23";
    db.cycles.push({
      id: "cyc-pr",
      studentId: "stu-1",
      name: "力量期",
      startWeek: start,
      weeks: 4,
    });
    db.repRecords = [
      {
        id: "rep-1",
        studentId: "stu-1",
        exercise: "高槓深蹲",
        reps: 1,
        kg: 160,
        date: "2026-11-01",
        note: "",
        updatedBy: "coach",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ];
    addDayWithRx(db, {
      id: "pr-w1",
      studentId: "stu-1",
      date: start,
      weekNo: 1,
      exercise: "高槓深蹲",
      logged: [
        { loadKg: 120, reps: 5, rpe: 0, rpeSource: "picked" }, // RPE 0 不計入 e1RM 與 RPE 偏差
        { loadKg: 128, reps: 5, rpe: 8, rpeSource: "default" }, // default 不計入 e1RM 與 RPE 偏差
      ],
    });

    const res = buildExerciseQuickPreview(db, "stu-1", "高槓深蹲", {
      week: addDays(start, 7),
      dayNo: 1,
      today: addDays(start, 7),
    });

    const km = res!.keyMetrics;
    expect(km.relativeIntensity.basisLabel).toBe("手動最佳 1RM");
    expect(km.relativeIntensity.reference1rmKg).toBe(160);
    // 平均重量 (120*5 + 128*5)/10 = 124 -> 124/160 = 77.5%；頂組 128/160 = 80%
    expect(km.averageWeight.avgKg).toBe(124);
    expect(km.relativeIntensity.avgPct).toBe(77.5);
    expect(km.relativeIntensity.topPct).toBe(80);
    // 兩組皆無有效 RPE -> RPE 偏差為 null（絕不畫成 0）
    expect(km.rpeDeviation.avg).toBeNull();
    expect(km.rpeDeviation.validSets).toBe(0);
    expect(km.rpeDeviation.perSet.map((x) => x.deviation)).toEqual([null, null]);
  });
});
