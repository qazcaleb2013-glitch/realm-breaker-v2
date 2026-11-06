import { describe, expect, it } from "vitest";
import { liftMinimumDone, summarizeToday, type SummaryLift } from "./today-summary";

function lift(partial: Partial<SummaryLift> & Pick<SummaryLift, "prescription">): SummaryLift {
  return {
    sets: [],
    acceptedEarlyStop: false,
    ...partial,
  };
}

const set = (loadKg: number, reps: number, rpe: number, isWorkingSet = true) => ({
  loadKg,
  reps,
  rpe,
  isWorkingSet,
});

describe("summarizeToday", () => {
  it("沒有課表時是空的總結", () => {
    expect(summarizeToday([])).toMatchObject({
      exercisesTotal: 0,
      allComplete: false,
      percent: 0,
      volumeKg: 0,
      avgRpe: null,
      e1rms: [],
    });
  });

  it("依正式組計算進度、訓練量、平均 RPE，熱身不計入訓練量", () => {
    const summary = summarizeToday([
      lift({
        prescription: { exercise: "背蹲", isMainLift: true, defaultSets: 4 },
        sets: [set(60, 5, 5, false), set(140, 5, 7), set(140, 5, 8)],
      }),
      lift({
        prescription: { exercise: "槓鈴臥推", isMainLift: true, defaultSets: 3 },
        sets: [set(100, 5, 8), set(100, 5, 8), set(100, 5, 8.5)],
      }),
    ]);
    expect(summary.exercisesDone).toBe(1);
    expect(summary.exercisesTotal).toBe(2);
    expect(summary.workingDone).toBe(5);
    expect(summary.workingTarget).toBe(7);
    expect(summary.percent).toBe(Math.round((5 / 7) * 100));
    expect(summary.loggedSets).toBe(6);
    expect(summary.warmupSets).toBe(1);
    expect(summary.volumeKg).toBe(140 * 5 * 2 + 100 * 5 * 3);
    expect(summary.avgRpe).toBe(7.9);
    expect(summary.allComplete).toBe(false);
    expect(summary.e1rms.map((item) => item.exercise)).toEqual(["背蹲", "槓鈴臥推"]);
    expect(summary.e1rms[0].kg).toBeGreaterThan(140);
  });

  it("提前停組算完成，加組不會把進度算超過 100%", () => {
    const summary = summarizeToday([
      lift({
        prescription: { exercise: "背蹲", isMainLift: true, defaultSets: 4 },
        acceptedEarlyStop: true,
        sets: [set(150, 3, 9), set(150, 3, 9.5)],
      }),
      lift({
        prescription: { exercise: "划船", isMainLift: false, defaultSets: 3 },
        sets: [set(80, 8, 8), set(80, 8, 8), set(80, 8, 8), set(80, 8, 8)],
      }),
    ]);
    expect(summary.allComplete).toBe(true);
    expect(summary.percent).toBe(100);
    expect(summary.workingDone).toBe(6);
    expect(summary.e1rms).toHaveLength(1);
    expect(summary.e1rms[0].exercise).toBe("背蹲");
  });

  it("超過 12 次或沒有正式組時不估 e1RM", () => {
    const summary = summarizeToday([
      lift({
        prescription: { exercise: "硬舉", isMainLift: true, defaultSets: 1 },
        sets: [set(100, 15, 8)],
      }),
    ]);
    expect(
      liftMinimumDone(
        lift({
          prescription: { exercise: "硬舉", isMainLift: true, defaultSets: 1 },
          sets: [set(100, 15, 8)],
        }),
      ),
    ).toBe(true);
    expect(summary.e1rms).toEqual([]);
    expect(summary.avgRpe).toBe(8);
  });
});
