import { describe, expect, it } from "vitest";
import { defaultLibrary } from "@/lib/exercise-library";
import { buildSixPatternsReport, classifyMovement } from "@/lib/six-patterns";
import type { Database } from "@/lib/types";

describe("classifyMovement 六大動作模式分類", () => {
  const lib = defaultLibrary();

  it("正確區分六大動作模式與核心／單關節孤立動作", () => {
    expect(classifyMovement("低槓深蹲", lib)).toBe("squat");
    expect(classifyMovement("SSB深蹲", lib)).toBe("squat");
    expect(classifyMovement("保加利亞分腿蹲", lib)).toBe("squat");
    expect(classifyMovement("腿推", lib)).toBe("squat");

    expect(classifyMovement("傳統硬舉", lib)).toBe("hinge");
    expect(classifyMovement("相撲硬舉", lib)).toBe("hinge");
    expect(classifyMovement("羅馬尼亞硬舉", lib)).toBe("hinge");
    expect(classifyMovement("臀推", lib)).toBe("hinge");

    expect(classifyMovement("賽推", lib)).toBe("hpush");
    expect(classifyMovement("窄距臥推", lib)).toBe("hpush");
    expect(classifyMovement("伏地挺身", lib)).toBe("hpush");
    expect(classifyMovement("雙槓撐體", lib)).toBe("hpush");

    expect(classifyMovement("槓鈴肩推", lib)).toBe("vpush");
    expect(classifyMovement("實力推", lib)).toBe("vpush");

    expect(classifyMovement("潘德雷划船", lib)).toBe("hpull");
    expect(classifyMovement("繩索面拉", lib)).toBe("hpull");

    expect(classifyMovement("引體向上", lib)).toBe("vpull");
    expect(classifyMovement("滑輪下拉", lib)).toBe("vpull");

    // 易混淆邊界：直臂下壓是單關節、滾輪是核心
    expect(classifyMovement("直臂下壓", lib)).toBe("single");
    expect(classifyMovement("二頭彎舉", lib)).toBe("single");
    expect(classifyMovement("腹肌滾輪", lib)).toBe("core");
    expect(classifyMovement("神祕怪動作", lib)).toBe("unknown");
  });
});

describe("buildSixPatternsReport 發展比例與容量平衡", () => {
  function baseDb(): Database {
    return {
      users: [],
      coaches: [{ id: "c1", name: "教練" }],
      students: [{ id: "s1", coachId: "c1", name: "測試學員", active: true, coachNote: "" }],
      days: [{ id: "d1", studentId: "s1", date: "2026-12-21", title: "", weekNo: 1, isD2: false }],
      prescriptions: [
        { id: "p-sq", dayId: "d1", studentId: "s1", order: 0, exercise: "低槓深蹲", isMain: true, sets: 4, reps: 5, targetRpe: 8, loadMinKg: 140, loadMaxKg: 150, plannedKg: 145, volumeMode: "anchored", maxExtraSets: 0, note: "" },
        { id: "p-dl", dayId: "d1", studentId: "s1", order: 1, exercise: "傳統硬舉", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 160, loadMaxKg: 170, plannedKg: 165, volumeMode: "anchored", maxExtraSets: 0, note: "" },
        { id: "p-bp", dayId: "d1", studentId: "s1", order: 2, exercise: "賽推", isMain: true, sets: 5, reps: 5, targetRpe: 8, loadMinKg: 95, loadMaxKg: 100, plannedKg: 100, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      ],
      sets: [
        ...[1, 2, 3, 4].map((n) => ({ id: `sq-${n}`, prescriptionId: "p-sq", studentId: "s1", setNo: n, isWorking: true, loadKg: 145, reps: 5, rpe: 8, rpeSource: "picked" as const, note: "", at: "2026-12-21T10:00:00Z" })),
        ...[1, 2, 3].map((n) => ({ id: `dl-${n}`, prescriptionId: "p-dl", studentId: "s1", setNo: n, isWorking: true, loadKg: 165, reps: 5, rpe: 8, rpeSource: "picked" as const, note: "", at: "2026-12-21T10:20:00Z" })),
        ...[1, 2, 3, 4, 5].map((n) => ({ id: `bp-${n}`, prescriptionId: "p-bp", studentId: "s1", setNo: n, isWorking: true, loadKg: 95, reps: 5, rpe: 8, rpeSource: "picked" as const, note: "", at: "2026-12-21T10:40:00Z" })),
      ],
      adjustments: [],
      readiness: [{ id: "r1", studentId: "s1", date: "2026-12-21", sleepHours: 7.5, hrv: null, restingHr: null, gripKg: null, steps: null, bodyweightKg: 80, soreness: null, stress: null, mood: null }],
      threads: [],
      cycles: [],
      videos: [],
    };
  }

  it("上肢有推無拉時標示紅燈失衡，並算出蹲／拉／推的力量比值", () => {
    const rep = buildSixPatternsReport(baseDb(), "s1", "2026-12-21");
    expect(rep.totalHardSets).toBe(12);
    expect(rep.balance.upperPushSets).toBe(5);
    expect(rep.balance.upperPullSets).toBe(0);
    expect(rep.balance.flag).toBe("red");

    const hingeSq = rep.ratios.find((r) => r.id === "hinge-squat")!;
    expect(hingeSq.ratio).not.toBeNull();
    expect(hingeSq.ratio!).toBeGreaterThan(1.0);
    expect(hingeSq.ratio!).toBeLessThan(1.25);
    expect(hingeSq.flag).toBe("green");

    // 未安排垂直推與拉類時，比值應為 null 並誠實標示缺資料，絕不捏造
    const vpushRatio = rep.ratios.find((r) => r.id === "vpush-hpush")!;
    expect(vpushRatio.ratio).toBeNull();
    expect(vpushRatio.flag).toBe("none");
  });

  it("補齊划船與引體向上後，推拉平衡轉為綠燈，且引體可結合體重換算 e1RM", () => {
    const db = baseDb();
    db.prescriptions.push(
      { id: "p-row", dayId: "d1", studentId: "s1", order: 3, exercise: "槓鈴划船", isMain: false, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" },
      { id: "p-pu", dayId: "d1", studentId: "s1", order: 4, exercise: "引體向上", isMain: false, sets: 3, reps: 6, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" },
    );
    for (const n of [1, 2, 3]) {
      db.sets.push(
        { id: `row-${n}`, prescriptionId: "p-row", studentId: "s1", setNo: n, isWorking: true, loadKg: 90, reps: 5, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-21T11:00:00Z" },
        { id: `pu-${n}`, prescriptionId: "p-pu", studentId: "s1", setNo: n, isWorking: true, loadKg: 5, reps: 6, rpe: 8, rpeSource: "picked", note: "", at: "2026-12-21T11:10:00Z" },
      );
    }
    const rep = buildSixPatternsReport(db, "s1", "2026-12-21");
    expect(rep.balance.upperPushSets).toBe(5);
    expect(rep.balance.upperPullSets).toBe(6);
    expect(rep.balance.flag).toBe("green");
    const vpull = rep.patterns.find((p) => p.pattern === "vpull")!;
    expect(vpull.e1rmKg).not.toBeNull();
    expect(vpull.e1rmSource).toContain("含體重");
  });
});
