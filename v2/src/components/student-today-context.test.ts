import { describe, expect, it } from "vitest";
import { planItemLine } from "./student-today-context";

describe("planItemLine 本週課表預覽摘要", () => {
  it("Top set 完整呈現目標 RPE、回拉 RPE 與重量區間", () => {
    const line = planItemLine({
      exercise: "低槓深蹲",
      isMain: true,
      sets: 4,
      reps: 5,
      effort: "rpe",
      targetRpe: 8,
      targetRir: null,
      scheme: "topset",
      topSetReps: 5,
      backoffPct: 90,
      backoffRpe: 7.5,
      loadMinKg: 225,
      loadMaxKg: 232.5,
    });
    expect(line).toBe("Top 5 下＋回拉 3×5（90%）・目標 RPE 8／回拉 RPE 7.5・225 至 232.5 kg");
  });

  it("Top set 回拉 RPE 與頂組相同時不重複顯示", () => {
    const line = planItemLine({
      exercise: "低槓深蹲",
      isMain: true,
      sets: 4,
      reps: 5,
      effort: "rpe",
      targetRpe: 8,
      targetRir: null,
      scheme: "topset",
      topSetReps: 5,
      backoffPct: 90,
      backoffRpe: 8,
      loadMinKg: 225,
      loadMaxKg: 232.5,
    });
    expect(line).toBe("Top 5 下＋回拉 3×5（90%）・目標 RPE 8・225 至 232.5 kg");
  });

  it("直排組、RIR 與 MRS 各自呈現正確目標標示", () => {
    expect(
      planItemLine({
        exercise: "傳統硬舉",
        isMain: true,
        sets: 3,
        reps: 5,
        effort: "rpe",
        targetRpe: 7,
        targetRir: null,
        scheme: "straight",
        topSetReps: null,
        backoffPct: null,
        loadMinKg: 180,
        loadMaxKg: 190,
      }),
    ).toBe("3×5・目標 RPE 7・180 至 190 kg");

    expect(
      planItemLine({
        exercise: "引體向上",
        isMain: false,
        sets: 3,
        reps: 10,
        effort: "rir",
        targetRpe: 8,
        targetRir: 2,
        scheme: "straight",
        topSetReps: null,
        backoffPct: null,
        loadMinKg: 0,
        loadMaxKg: 0,
      }),
    ).toBe("3×10・目標 RIR 2");

    expect(
      planItemLine({
        exercise: "單臂cable划船",
        isMain: false,
        sets: 3,
        reps: 12,
        effort: "mrs",
        targetRpe: 10,
        targetRir: null,
        scheme: "straight",
        topSetReps: null,
        backoffPct: null,
        loadMinKg: 0,
        loadMaxKg: 0,
      }),
    ).toBe("3×12・做到技術力竭（MRS）");
  });
});
