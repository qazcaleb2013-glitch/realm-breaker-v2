import { describe, expect, it } from "vitest";
import {
  computeBackoffWeight,
  describeCurrentSet,
  describeSetProgress,
  formatStudentPrescriptionCompact,
  formatStudentPrescriptionLines,
  workingSetBadge,
  type StudentRxLike,
} from "./student-prescription";

const deadliftTopset = (over?: Partial<StudentRxLike>): StudentRxLike => ({
  isMain: true,
  sets: 4,
  reps: 6,
  effort: "rpe",
  targetRpe: 6.5,
  targetRir: null,
  loadMinKg: 185,
  loadMaxKg: 195,
  plannedKg: 190,
  volumeMode: "anchored",
  maxExtraSets: 0,
  scheme: "topset",
  topSetReps: 5,
  backoffPct: 65,
  backoffRpe: 7,
  ...over,
});

const straightMain = (over?: Partial<StudentRxLike>): StudentRxLike => ({
  isMain: true,
  sets: 4,
  reps: 5,
  effort: "rpe",
  targetRpe: 7.5,
  targetRir: null,
  loadMinKg: 150,
  loadMaxKg: 160,
  plannedKg: 155,
  volumeMode: "anchored",
  maxExtraSets: 0,
  scheme: "straight",
  topSetReps: null,
  backoffPct: null,
  backoffRpe: null,
  ...over,
});

describe("formatStudentPrescriptionLines 學員端白話處方", () => {
  it("頂組＋回拉組（未記頂組）：分成兩列並依頂組重量區間以 2.5 kg 級距計算回拉重量", () => {
    const lines = formatStudentPrescriptionLines(deadliftTopset());
    expect(lines).toHaveLength(2);
    expect(lines[0].text).toBe("頂組 1 組 × 5 下 · RPE 6.5 · 185 至 195 kg");
    expect(lines[1].text).toBe("回拉組 3 組 × 6 下 · RPE 7 · 約 120 至 127.5 kg（頂組的 65%）");
    for (const line of lines) {
      expect(line.text).not.toMatch(/\bTop\b/i);
      expect(line.text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it("頂組＋回拉組（已記頂組）：依實際頂組重量計算回拉重量，並尊重教練設定的槓片級距", () => {
    const linesDefault = formatStudentPrescriptionLines(deadliftTopset(), { topKgLogged: 190 });
    expect(linesDefault[1].text).toBe("回拉組 3 組 × 6 下 · RPE 7 · 約 122.5 kg（頂組的 65%）");

    const lines125 = formatStudentPrescriptionLines(deadliftTopset({ backoffPct: 85 }), {
      topKgLogged: 140,
      coachStep: 1.25,
    });
    expect(lines125[1].text).toBe("回拉組 3 組 × 6 下 · RPE 7 · 約 118.75 kg（頂組的 85%）");

    const lines5 = formatStudentPrescriptionLines(deadliftTopset(), {
      topKgLogged: 190,
      coachStep: 5,
    });
    expect(lines5[1].text).toBe("回拉組 3 組 × 6 下 · RPE 7 · 約 125 kg（頂組的 65%）");
  });

  it("頂組＋回拉組：回拉 RPE 未設時沿用頂組目標 RPE；單一重量與無重量皆正確顯示", () => {
    const sameRpe = formatStudentPrescriptionLines(
      deadliftTopset({ backoffRpe: null, loadMinKg: 190, loadMaxKg: 190, plannedKg: 190 }),
    );
    expect(sameRpe[0].text).toBe("頂組 1 組 × 5 下 · RPE 6.5 · 190 kg");
    expect(sameRpe[1].text).toBe("回拉組 3 組 × 6 下 · RPE 6.5 · 約 122.5 kg（頂組的 65%）");

    const noLoad = formatStudentPrescriptionLines(
      deadliftTopset({ loadMinKg: 0, loadMaxKg: 0, plannedKg: 0 }),
    );
    expect(noLoad[0].text).toBe("頂組 1 組 × 5 下 · RPE 6.5");
    expect(noLoad[1].text).toBe("回拉組 3 組 × 6 下 · RPE 7 · 頂組的 65%");
  });

  it("固定組數主項、輔助項（RPE / RIR / 技術力竭）、容量加組與無限加組都使用白話繁中", () => {
    expect(formatStudentPrescriptionLines(straightMain())[0].text).toBe(
      "4 組 × 5 下 · 目標 RPE 7.5 · 150 至 160 kg",
    );

    expect(
      formatStudentPrescriptionLines(
        straightMain({
          isMain: false,
          sets: 3,
          reps: 10,
          effort: "rir",
          targetRpe: 8,
          targetRir: 2,
          loadMinKg: 0,
          loadMaxKg: 0,
          plannedKg: 0,
        }),
      )[0].text,
    ).toBe("3 組 × 10 下 · 目標 RIR 2（保留 2 下）");

    expect(
      formatStudentPrescriptionLines(
        straightMain({
          isMain: false,
          sets: 3,
          reps: 12,
          effort: "mrs",
          targetRpe: 10,
          loadMinKg: 0,
          loadMaxKg: 0,
          plannedKg: 0,
        }),
      )[0].text,
    ).toBe("3 組 × 12 下 · 做到技術力竭（動作變形即停）");

    expect(
      formatStudentPrescriptionLines(
        straightMain({
          isMain: false,
          sets: 3,
          reps: 8,
          targetRpe: 8,
          volumeMode: "capacity",
          maxExtraSets: 2,
          loadMinKg: 0,
          loadMaxKg: 0,
          plannedKg: 0,
        }),
      )[0].text,
    ).toBe("3 至 5 組 × 8 下 · 目標 RPE 8");

    expect(
      formatStudentPrescriptionLines(
        straightMain({
          sets: 3,
          reps: 5,
          targetRpe: 0,
          volumeMode: "unlimited",
        }),
      )[0].text,
    ).toBe("至少 3 組 × 5 下 · 目標 RPE <4 · 150 至 160 kg · 可依體感加組");
  });

  it("頂組區間換算後上下限四捨五入到同一重量時不重複顯示區間", () => {
    const info = computeBackoffWeight({ loadMinKg: 100, loadMaxKg: 101, plannedKg: 100.5, backoffPct: 65 });
    expect(info.loadText).toBe("約 65 kg（頂組的 65%）");
  });

  it("收合精簡摘要使用白話中文", () => {
    expect(formatStudentPrescriptionCompact(deadliftTopset())).toBe("頂組 1 組 × 5 下 · 回拉 3 組 × 6 下");
    expect(formatStudentPrescriptionCompact(straightMain())).toBe("4 組 × 5 下");
  });
});

describe("describeSetProgress 與 workingSetBadge 組數進度細分", () => {
  it("頂組＋回拉組顯示頂組與回拉各自進度", () => {
    const rx = deadliftTopset();
    expect(describeSetProgress(rx, 0)).toMatchObject({
      primaryLabel: "0 / 4 組",
      breakdownLabel: "頂組 0/1 · 回拉 0/3",
    });
    expect(describeSetProgress(rx, 1)).toMatchObject({
      primaryLabel: "1 / 4 組",
      breakdownLabel: "頂組 1/1 · 回拉 0/3",
    });
    expect(describeSetProgress(rx, 2)).toMatchObject({
      primaryLabel: "2 / 4 組",
      breakdownLabel: "頂組 1/1 · 回拉 1/3",
    });
    expect(describeSetProgress(rx, 4)).toMatchObject({
      primaryLabel: "4 / 4 組",
      breakdownLabel: "頂組 1/1 · 回拉 3/3",
    });
  });

  it("直排組與容量加組顯示清楚進度，沒有多餘細分", () => {
    expect(describeSetProgress(straightMain(), 2)).toMatchObject({
      primaryLabel: "2 / 4 組",
      breakdownLabel: null,
    });
    expect(describeSetProgress(straightMain({ volumeMode: "capacity", sets: 3, maxExtraSets: 2 }), 3)).toMatchObject({
      primaryLabel: "3 / 3 至 5 組",
      breakdownLabel: null,
    });
  });

  it("workingSetBadge 區分頂組、回拉組與直排組", () => {
    const top = deadliftTopset();
    expect(workingSetBadge(top, 1)).toBe("頂組");
    expect(workingSetBadge(top, 2)).toBe("回拉 1");
    expect(workingSetBadge(top, 4)).toBe("回拉 3");

    const str = straightMain();
    expect(workingSetBadge(str, 1)).toBe("01");
    expect(workingSetBadge(str, 2)).toBe("02");
  });
});

describe("describeCurrentSet 輸入區目前組別標示與目標切換", () => {
  it("頂組未記 -> 顯示第 1 組 · 頂組，帶入頂組目標次數、RPE 與計畫重量", () => {
    const cur = describeCurrentSet(deadliftTopset(), []);
    expect(cur.headerLabel).toBe("第 1 組 · 頂組 · 目標 5 下 @RPE 6.5");
    expect(cur.titleLabel).toBe("第 1 組 · 頂組");
    expect(cur.targetSummary).toBe("目標 5 下 @RPE 6.5");
    expect(cur.targetReps).toBe(5);
    expect(cur.targetRpe).toBe(6.5);
    expect(cur.suggestedLoadKg).toBe(190);
    expect(cur.isRangeApplicable).toBe(true);
    expect(cur.loadHint).toBe("頂組區間 185 至 195 kg");
  });

  it("記錄頂組後自動切換至回拉組 1/3，目標切回拉次數與 RPE，重量依實際頂組計算", () => {
    const cur = describeCurrentSet(deadliftTopset(), [{ loadKg: 190, reps: 5, rpe: 6.5 }]);
    expect(cur.headerLabel).toBe("第 2 組 · 回拉組 1/3 · 目標 6 下 @RPE 7");
    expect(cur.titleLabel).toBe("第 2 組 · 回拉組 1/3");
    expect(cur.targetSummary).toBe("目標 6 下 @RPE 7");
    expect(cur.targetReps).toBe(6);
    expect(cur.targetRpe).toBe(7);
    expect(cur.suggestedLoadKg).toBe(122.5);
    expect(cur.calculatedBackoffKg).toBe(122.5);
    expect(cur.isRangeApplicable).toBe(false);
    expect(cur.loadHint).toBe("依頂組 190 kg 的 65% · 約 122.5 kg");
  });

  it("回拉第 2 組保留學員上一回拉組微調的重量，同時顯示組別進度 2/3", () => {
    const cur = describeCurrentSet(deadliftTopset(), [
      { loadKg: 190, reps: 5, rpe: 6.5 },
      { loadKg: 125, reps: 6, rpe: 7 },
    ]);
    expect(cur.headerLabel).toBe("第 3 組 · 回拉組 2/3 · 目標 6 下 @RPE 7");
    expect(cur.suggestedLoadKg).toBe(125);
    expect(cur.calculatedBackoffKg).toBe(122.5);
  });

  it("做完預定回拉組再加練時標示加練回拉組", () => {
    const cur = describeCurrentSet(deadliftTopset(), [
      { loadKg: 190, reps: 5, rpe: 6.5 },
      { loadKg: 122.5, reps: 6, rpe: 7 },
      { loadKg: 122.5, reps: 6, rpe: 7 },
      { loadKg: 122.5, reps: 6, rpe: 7 },
    ]);
    expect(cur.headerLabel).toBe("第 5 組 · 加練回拉組 · 目標 6 下 @RPE 7");
  });

  it("固定組數主項與 RIR / MRS 輔助項標示清楚", () => {
    const main = describeCurrentSet(straightMain(), []);
    expect(main.headerLabel).toBe("第 1 組 · 目標 5 下 @RPE 7.5");
    expect(main.isRangeApplicable).toBe(true);

    const rir = describeCurrentSet(
      straightMain({ isMain: false, effort: "rir", targetRir: 2, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0 }),
      [],
    );
    expect(rir.headerLabel).toBe("第 1 組 · 目標 5 下 · RIR 2（保留 2 下）");
    expect(rir.isRangeApplicable).toBe(false);

    const mrs = describeCurrentSet(
      straightMain({ isMain: false, effort: "mrs", reps: 12, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0 }),
      [],
    );
    expect(mrs.headerLabel).toBe("第 1 組 · 目標 12 下 · 做到技術力竭");
  });
});
