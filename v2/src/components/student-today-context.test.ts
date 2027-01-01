import { describe, expect, it } from "vitest";
import { planItemLine, planItemLines } from "./student-today-context";

describe("planItemLines / planItemLine 本週課表預覽摘要", () => {
  it("頂組＋回拉組以白話兩列完整呈現頂組與回拉 RPE、重量區間與估算回拉重量", () => {
    const item = {
      exercise: "低槓深蹲",
      isMain: true,
      sets: 4,
      reps: 5,
      effort: "rpe" as const,
      targetRpe: 8,
      targetRir: null,
      scheme: "topset",
      topSetReps: 5,
      backoffPct: 90,
      backoffRpe: 7.5,
      loadMinKg: 225,
      loadMaxKg: 232.5,
    };
    const lines = planItemLines(item);
    expect(lines).toEqual([
      "頂組 1 組 × 5 下 · RPE 8 · 225 至 232.5 kg",
      "回拉組 3 組 × 5 下 · RPE 7.5 · 約 202.5 至 210 kg（頂組的 90%）",
    ]);
    expect(planItemLine(item)).toBe(
      "頂組 1 組 × 5 下 · RPE 8 · 225 至 232.5 kg ／ 回拉組 3 組 × 5 下 · RPE 7.5 · 約 202.5 至 210 kg（頂組的 90%）",
    );
  });

  it("頂組＋回拉組回拉 RPE 與頂組相同時，兩列各自明確標示 RPE", () => {
    const lines = planItemLines({
      exercise: "傳統硬舉",
      isMain: true,
      sets: 4,
      reps: 6,
      effort: "rpe",
      targetRpe: 6.5,
      targetRir: null,
      scheme: "topset",
      topSetReps: 5,
      backoffPct: 65,
      backoffRpe: 6.5,
      loadMinKg: 185,
      loadMaxKg: 195,
    });
    expect(lines).toEqual([
      "頂組 1 組 × 5 下 · RPE 6.5 · 185 至 195 kg",
      "回拉組 3 組 × 6 下 · RPE 6.5 · 約 120 至 127.5 kg（頂組的 65%）",
    ]);
  });

  it("固定組數、RIR 與技術力竭各自呈現白話目標標示", () => {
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
    ).toBe("3 組 × 5 下 · 目標 RPE 7 · 180 至 190 kg");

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
    ).toBe("3 組 × 10 下 · 目標 RIR 2（保留 2 下）");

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
    ).toBe("3 組 × 12 下 · 做到技術力竭（動作變形即停）");
  });
});
