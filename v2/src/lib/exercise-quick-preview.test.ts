import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { buildExerciseQuickPreview } from "@/lib/exercise-quick-preview";
import type { Cycle, Database, Day, Effort, Prescription, SetLog } from "@/lib/types";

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
    exercise: string;
    isMain?: boolean;
    sets?: number;
    reps?: number;
    effort?: Effort;
    targetRpe?: number;
    loadMinKg?: number;
    loadMaxKg?: number;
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
    plannedKg: ((opts.loadMinKg ?? 140) + (opts.loadMaxKg ?? 150)) / 2,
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
});
