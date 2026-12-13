import { describe, expect, it } from "vitest";
import {
  applyPercentKg,
  clampToRangeMaxKg,
  evaluateDay,
  evaluateSession,
  recommendedNextSetLoad,
  roundToPlateKg,
  type AdjustmentDraft,
  type EvaluateInput,
  type PrescriptionInput,
  type RuleId,
  type SetInput,
} from "./rules";

function prescription(
  partial: Partial<PrescriptionInput> = {},
): PrescriptionInput {
  return {
    id: "squat",
    exercise: "背蹲",
    isMainLift: true,
    defaultSets: 4,
    reps: 5,
    loadRangeMinKg: 100,
    loadRangeMaxKg: 110,
    maxExtraSets: 1,
    volumeMode: "capacity",
    scheme: "standard",
    targetRpe: 8,
    plannedLoadKg: 105,
    ...partial,
  };
}

function logged(
  partial: Partial<SetInput> &
    Pick<SetInput, "setNo" | "loadKg" | "reps" | "rpe">,
): SetInput {
  return {
    isWorkingSet: true,
    qualityOk: null,
    ...partial,
  };
}

function run(
  overrides: {
    prescription?: Partial<PrescriptionInput>;
    sets?: SetInput[];
    readinessAvg?: number | null;
    previousLoadKg?: number | null;
    isD2Day?: boolean;
    acceptedEarlyStop?: boolean;
  } = {},
): AdjustmentDraft[] {
  const input: EvaluateInput = {
    prescription: prescription(overrides.prescription),
    sets: overrides.sets ?? [],
    readinessAvg:
      overrides.readinessAvg === undefined ? 4 : overrides.readinessAvg,
    previousLoadKg:
      overrides.previousLoadKg === undefined ? 100 : overrides.previousLoadKg,
    isD2Day: overrides.isD2Day ?? false,
    acceptedEarlyStop: overrides.acceptedEarlyStop ?? false,
  };
  return evaluateSession(input);
}

function inputOf(
  overrides: {
    prescription?: Partial<PrescriptionInput>;
    sets?: SetInput[];
    readinessAvg?: number | null;
    previousLoadKg?: number | null;
    isD2Day?: boolean;
    acceptedEarlyStop?: boolean;
  } = {},
): EvaluateInput {
  return {
    prescription: prescription(overrides.prescription),
    sets: overrides.sets ?? [],
    readinessAvg:
      overrides.readinessAvg === undefined ? 4 : overrides.readinessAvg,
    previousLoadKg:
      overrides.previousLoadKg === undefined ? 100 : overrides.previousLoadKg,
    isD2Day: overrides.isD2Day ?? false,
    acceptedEarlyStop: overrides.acceptedEarlyStop ?? false,
  };
}

function byId(events: AdjustmentDraft[], ruleId: RuleId) {
  return events.find((event) => event.ruleId === ruleId);
}

function straight(
  count: number,
  loadKg: number,
  reps: number,
  rpe: number,
): SetInput[] {
  return Array.from({ length: count }, (_, index) =>
    logged({ setNo: index + 1, loadKg, reps, rpe }),
  );
}

describe("槓片級距", () => {
  it("把 −3% 之後的 97 kg 進到 97.5 kg", () => {
    expect(applyPercentKg(100, -3)).toBe(97);
    expect(roundToPlateKg(97)).toBe(97.5);
  });

  it("把 +5% 的 115.5 kg 收到 115 kg，+2.5% 的 107.625 kg 收到 107.5 kg", () => {
    expect(roundToPlateKg(applyPercentKg(110, 5))).toBe(115);
    expect(roundToPlateKg(applyPercentKg(105, 2.5))).toBe(107.5);
    expect(roundToPlateKg(applyPercentKg(100, 2.5))).toBe(102.5);
  });

  it("把 +3% 的 103 kg 收到 102.5 kg，超過上限則停在不超過上限的級距", () => {
    expect(roundToPlateKg(applyPercentKg(100, 3))).toBe(102.5);
    expect(clampToRangeMaxKg(applyPercentKg(108, 3), 110)).toBe(110);
  });
});

describe("規則 B", () => {
  it("最後正式組 RPE 達目標＋1 時維持，即使同時符合 +5% 條件", () => {
    const events = run({
      sets: straight(5, 110, 5, 9),
    });
    const event = byId(events, "R-B-HOLD");
    expect(event?.loadDeltaPct).toBe(0);
    expect(event?.suggestedLoadKg).toBe(110);
    expect(event?.explanation).toContain("過重");
    expect(byId(events, "R-B-PLUS5")).toBeUndefined();
  });

  it("任一正式組次數不足也視為過重並維持", () => {
    const sets = straight(4, 105, 5, 8);
    sets[1] = logged({ setNo: 2, loadKg: 105, reps: 4, rpe: 8 });
    const event = byId(run({ sets }), "R-B-HOLD");
    expect(event?.loadDeltaPct).toBe(0);
    expect(event?.explanation).toContain("次數");
    expect(event?.suggestedLoadKg).toBe(105);
  });

  it("RPE 8.5 仍低於目標＋1，不因此過重", () => {
    const event = byId(run({ sets: straight(4, 105, 5, 8.5) }), "R-B-PLUS2.5");
    expect(event?.loadDeltaPct).toBe(2.5);
  });

  it("最後正式組達區間上限且組數多於預設時 +5%", () => {
    const event = byId(run({ sets: straight(5, 110, 5, 8) }), "R-B-PLUS5");
    expect(event?.loadDeltaPct).toBe(5);
    expect(event?.suggestedLoadKg).toBe(115);
    expect(event?.relatedRuleIds).toEqual([]);
    expect(event?.scope).toBe("next_session");
  });

  it("完成訓練但沒有同時達上限又加組時 +2.5%", () => {
    const belowMax = byId(run({ sets: straight(4, 105, 5, 8) }), "R-B-PLUS2.5");
    expect(belowMax?.loadDeltaPct).toBe(2.5);
    expect(belowMax?.suggestedLoadKg).toBe(107.5);

    const atMaxNoExtra = byId(
      run({ sets: straight(4, 110, 5, 8) }),
      "R-B-PLUS2.5",
    );
    expect(atMaxNoExtra?.loadDeltaPct).toBe(2.5);
    expect(atMaxNoExtra?.suggestedLoadKg).toBe(112.5);
  });

  it("組數不足且未採用提前停組時維持，不給 +2.5%", () => {
    const event = byId(run({ sets: straight(2, 100, 5, 7) }), "R-B-HOLD");
    expect(event?.loadDeltaPct).toBe(0);
    expect(event?.explanation).toContain("未完成訓練");
    expect(byId(run({ sets: straight(2, 100, 5, 7) }), "R-B-PLUS2.5")).toBeUndefined();
  });

  it("採用提前停組後，其餘完成條件仍可 +2.5%", () => {
    const event = byId(
      run({
        sets: straight(2, 105, 5, 8),
        acceptedEarlyStop: true,
      }),
      "R-B-PLUS2.5",
    );
    expect(event?.loadDeltaPct).toBe(2.5);
  });

  it("熱身組不參與最後正式組判斷", () => {
    const sets = [
      logged({
        setNo: 1,
        loadKg: 60,
        reps: 5,
        rpe: 9,
        isWorkingSet: false,
      }),
      ...straight(4, 105, 5, 8).map((set) => ({ ...set, setNo: set.setNo + 1 })),
    ];
    const event = byId(run({ sets }), "R-B-PLUS2.5");
    expect(event?.loadDeltaPct).toBe(2.5);
    expect(event?.inputs.lastLoadKg).toBe(105);
    expect(event?.inputs.lastRpe).toBe(8);
  });
});

describe("當日第一組超標 −3%", () => {
  it("主項第 1 個正式組 RPE 高於目標時，後續組為 −3% 並進級距", () => {
    const events = run({
      sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 8.5 })],
    });
    const event = byId(events, "R-SD-OVERSHOOT");
    expect(event?.loadDeltaPct).toBe(-3);
    expect(event?.suggestedLoadKg).toBe(97.5);
    expect(event?.scope).toBe("same_day");
    expect(event?.explanation).toContain("3%");
  });

  it("前面的熱身組不算第 1 個正式組", () => {
    const event = byId(
      run({
        sets: [
          logged({
            setNo: 1,
            loadKg: 60,
            reps: 5,
            rpe: 6,
            isWorkingSet: false,
          }),
          logged({ setNo: 2, loadKg: 100, reps: 5, rpe: 9 }),
        ],
      }),
      "R-SD-OVERSHOOT",
    );
    expect(event?.suggestedLoadKg).toBe(97.5);
    expect(event?.inputs.setNo).toBe(2);
  });

  it("RPE 等於目標時不降重", () => {
    expect(
      byId(
        run({ sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 8 })] }),
        "R-SD-OVERSHOOT",
      ),
    ).toBeUndefined();
  });

  it("輔助項不套用主項超標降重", () => {
    expect(
      byId(
        run({
          prescription: { isMainLift: false, exercise: "羅馬尼亞硬舉" },
          sets: [logged({ setNo: 1, loadKg: 90, reps: 8, rpe: 9 })],
        }),
        "R-SD-OVERSHOOT",
      ),
    ).toBeUndefined();
  });

  it("第 1 個正式組已經超標時走降重，不同時建議停組", () => {
    const events = run({
      sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 9 })],
    });
    expect(byId(events, "R-SD-OVERSHOOT")).toBeDefined();
    expect(byId(events, "R-SD-STOP")).toBeUndefined();
  });
});

describe("準備度只紀錄", () => {
  it("低、中、未填的準備度都不改變當日或下一堂重量", () => {
    const sets = straight(5, 110, 5, 8);
    const low = run({ readinessAvg: 1.5, sets });
    const mid = run({ readinessAvg: 2.4, sets });
    const high = run({ readinessAvg: 5, sets });
    const missing = run({ readinessAvg: null, sets });
    expect(low).toEqual(high);
    expect(mid).toEqual(high);
    expect(missing).toEqual(high);
    expect(run({ readinessAvg: 1.5, sets: [] })).toEqual([]);
    const event = byId(low, "R-B-PLUS5");
    expect(event?.loadDeltaPct).toBe(5);
    expect(event?.suggestedLoadKg).toBe(115);
    expect(event?.relatedRuleIds).toEqual([]);
  });
});

describe("R-D2CAP", () => {
  it("D2 主項 RPE ≥ 8 時把 +5% 截成 +2.5%", () => {
    const event = byId(
      run({
        isD2Day: true,
        sets: straight(5, 110, 5, 8),
      }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(2.5);
    expect(event?.suggestedLoadKg).toBe(112.5);
    expect(event?.relatedRuleIds).toContain("R-D2CAP");
    expect(event?.explanation).toContain("R-D2CAP");
    expect(event?.inputs.rawDeltaPct).toBe(5);
    expect(event?.inputs.appliedDeltaPct).toBe(2.5);
  });

  it("同一主項 RPE 低於 8 時不截斷", () => {
    const event = byId(
      run({
        isD2Day: true,
        sets: straight(5, 110, 5, 7.5),
      }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(5);
    expect(event?.relatedRuleIds).not.toContain("R-D2CAP");
  });

  it("不是 D2／技術日時，即使 RPE 8 也不截斷", () => {
    const event = byId(
      run({ isD2Day: false, sets: straight(5, 110, 5, 8) }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(5);
  });

  it("輔助項即使在 D2 且 RPE ≥ 8 也不套 R-D2CAP", () => {
    const event = byId(
      run({
        isD2Day: true,
        prescription: {
          id: "rdl",
          exercise: "羅馬尼亞硬舉",
          isMainLift: false,
          defaultSets: 3,
          reps: 8,
          loadRangeMinKg: 80,
          loadRangeMaxKg: 92.5,
          targetRpe: 8,
          plannedLoadKg: 85,
        },
        sets: straight(4, 92.5, 8, 8),
      }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(5);
    expect(event?.relatedRuleIds).not.toContain("R-D2CAP");
  });

  it("準備度低不截斷 D2，+5% 仍為 +2.5% 且只標 R-D2CAP", () => {
    const event = byId(
      run({
        isD2Day: true,
        readinessAvg: 1.25,
        sets: straight(5, 110, 5, 8),
      }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(2.5);
    expect(event?.suggestedLoadKg).toBe(112.5);
    expect(event?.relatedRuleIds).toEqual(["R-D2CAP"]);
  });
});

describe("當日第一組偏低 +3%", () => {
  it("第 1 個正式組 RPE ≤ 目標 − 1 時，後續組 +3% 並進級距", () => {
    const event = byId(
      run({ sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 7 })] }),
      "R-SD-UNDERSHOOT",
    );
    expect(event?.loadDeltaPct).toBe(3);
    expect(event?.suggestedLoadKg).toBe(102.5);
    expect(event?.scope).toBe("same_day");
    expect(event?.explanation).toContain("3%");
  });

  it("只低 0.5 不觸發", () => {
    expect(
      byId(
        run({ sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 7.5 })] }),
        "R-SD-UNDERSHOOT",
      ),
    ).toBeUndefined();
  });

  it("前面的熱身組不算第 1 個正式組", () => {
    const event = byId(
      run({
        sets: [
          logged({
            setNo: 1,
            loadKg: 60,
            reps: 5,
            rpe: 5,
            isWorkingSet: false,
          }),
          logged({ setNo: 2, loadKg: 100, reps: 5, rpe: 6 }),
        ],
      }),
      "R-SD-UNDERSHOOT",
    );
    expect(event?.suggestedLoadKg).toBe(102.5);
    expect(event?.inputs.setNo).toBe(2);
  });

  it("增加後不超過區間上限", () => {
    const event = byId(
      run({
        sets: [logged({ setNo: 1, loadKg: 108, reps: 5, rpe: 6 })],
      }),
      "R-SD-UNDERSHOOT",
    );
    expect(event?.suggestedLoadKg).toBe(110);
    expect(event?.explanation).toContain("區間上限");
  });

  it("輔助項的第 1 個正式組也適用", () => {
    const event = byId(
      run({
        prescription: {
          isMainLift: false,
          targetRpe: 7,
          loadRangeMaxKg: 92.5,
        },
        sets: [logged({ setNo: 1, loadKg: 80, reps: 8, rpe: 6 })],
      }),
      "R-SD-UNDERSHOOT",
    );
    expect(event?.suggestedLoadKg).toBe(82.5);
    expect(
      byId(
        run({
          prescription: { isMainLift: false, targetRpe: 7 },
          sets: [logged({ setNo: 1, loadKg: 80, reps: 8, rpe: 9 })],
        }),
        "R-SD-OVERSHOOT",
      ),
    ).toBeUndefined();
  });

  it("超標與偏低不會同時出現", () => {
    const events = run({
      sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 9 })],
    });
    expect(byId(events, "R-SD-OVERSHOOT")).toBeDefined();
    expect(byId(events, "R-SD-UNDERSHOOT")).toBeUndefined();
  });
});

describe("當日停組、加組與 3mrs", () => {
  it("前段組達到目標 RPE 時建議停掉剩餘組", () => {
    const event = byId(
      run({ sets: [logged({ setNo: 1, loadKg: 105, reps: 5, rpe: 8 })] }),
      "R-SD-STOP",
    );
    expect(event?.stopRemainingSets).toBe(true);
    expect(event?.explanation).toContain("停止");
  });

  it("熱身組 RPE 高也不觸發停組", () => {
    const sets = [logged({ setNo: 1, loadKg: 100, reps: 3, rpe: 8, isWorkingSet: false }), logged({ setNo: 2, loadKg: 110, reps: 2, rpe: 9, isWorkingSet: false })];
    expect(byId(run({ sets }), "R-SD-STOP")).toBeUndefined();
  });

  it("只有預設最後一組達到目標時不停組", () => {
    const sets = [7, 7.5, 7.5, 8].map((rpe, index) =>
      logged({ setNo: index + 1, loadKg: 105, reps: 5, rpe }),
    );
    expect(byId(run({ sets }), "R-SD-STOP")).toBeUndefined();
  });

  it("輔助項打到上限且 RPE 仍低於目標時可加 1 組", () => {
    const event = byId(
      run({
        prescription: {
          id: "rdl",
          isMainLift: false,
          exercise: "羅馬尼亞硬舉",
          defaultSets: 3,
          reps: 8,
          loadRangeMaxKg: 92.5,
          targetRpe: 7,
          maxExtraSets: 1,
        },
        sets: straight(3, 92.5, 8, 6),
      }),
      "R-ACC-RANGE",
    );
    expect(event?.extraSetsAllowed).toBe(1);
  });

  it("RPE 已達目標時不加組", () => {
    expect(
      byId(
        run({
          prescription: {
            isMainLift: false,
            volumeMode: "capacity",
            defaultSets: 3,
            targetRpe: 7,
            maxExtraSets: 1,
          },
          sets: straight(3, 110, 8, 7),
        }),
        "R-ACC-RANGE",
      ),
    ).toBeUndefined();
  });

  it("3mrs 品質不合格時結束並建議停後續組", () => {
    const event = byId(
      run({
        prescription: {
          id: "split",
          exercise: "啞鈴分腿蹲",
          isMainLift: false,
          scheme: "3mrs",
          defaultSets: 3,
          reps: 10,
          targetRpe: 8,
        },
        sets: [
          logged({
            setNo: 1,
            loadKg: 20,
            reps: 12,
            rpe: 8,
            qualityOk: false,
          }),
        ],
      }),
      "R-3MRS",
    );
    expect(event?.stopRemainingSets).toBe(true);
    expect(event?.explanation).toContain("品質");
  });

  it("3mrs 次數下降時，下一堂不加重", () => {
    const event = byId(
      run({
        prescription: {
          id: "split",
          isMainLift: false,
          scheme: "3mrs",
          defaultSets: 3,
          reps: 8,
          loadRangeMinKg: 16,
          loadRangeMaxKg: 24,
          targetRpe: 8,
          plannedLoadKg: 24,
        },
        sets: [
          logged({ setNo: 1, loadKg: 24, reps: 12, rpe: 7, qualityOk: true }),
          logged({ setNo: 2, loadKg: 24, reps: 10, rpe: 8, qualityOk: true }),
          logged({ setNo: 3, loadKg: 24, reps: 10, rpe: 8, qualityOk: true }),
          logged({ setNo: 4, loadKg: 24, reps: 10, rpe: 8, qualityOk: true }),
        ],
      }),
      "R-B-PLUS5",
    );
    expect(event?.loadDeltaPct).toBe(0);
    expect(event?.relatedRuleIds).toContain("R-3MRS");
  });

  it("3mrs 的紀錄不會改變另一個主項的建議", () => {
    const squat = inputOf({
      sets: straight(5, 110, 5, 7.5),
    });
    const mrs = inputOf({
      prescription: {
        id: "split",
        exercise: "啞鈴分腿蹲",
        isMainLift: false,
        scheme: "3mrs",
        defaultSets: 3,
        reps: 10,
        targetRpe: 8,
        plannedLoadKg: 20,
        loadRangeMinKg: 16,
        loadRangeMaxKg: 24,
      },
      sets: [
        logged({ setNo: 1, loadKg: 20, reps: 8, rpe: 9, qualityOk: false }),
      ],
    });
    const before = evaluateDay([squat, mrs]).get("squat");
    const after = evaluateDay([
      squat,
      {
        ...mrs,
        sets: [
          logged({ setNo: 1, loadKg: 24, reps: 4, rpe: 10, qualityOk: false }),
        ],
      },
    ]).get("squat");
    expect(after).toEqual(before);
    expect(byId(before ?? [], "R-B-PLUS5")?.loadDeltaPct).toBe(5);
  });
});

describe("組數模式", () => {
  it("容量課做完最少組數且 RPE 仍低於目標時可加組，不必先打到區間上限", () => {
    const event = byId(
      run({
        prescription: {
          volumeMode: "capacity",
          isMainLift: true,
          defaultSets: 4,
          maxExtraSets: 2,
          targetRpe: 8,
        },
        sets: straight(4, 100, 5, 7),
      }),
      "R-ACC-RANGE",
    );
    expect(event?.extraSetsAllowed).toBe(2);
    expect(event?.inputs.lastLoadKg).toBe(100);
  });

  it("強度／技術不加組", () => {
    expect(
      byId(
        run({
          prescription: { volumeMode: "anchored", maxExtraSets: 2 },
          sets: straight(4, 100, 5, 6),
        }),
        "R-ACC-RANGE",
      ),
    ).toBeUndefined();
  });

  it("未滿最少組數不加組", () => {
    expect(
      byId(
        run({
          prescription: {
            volumeMode: "capacity",
            defaultSets: 4,
            maxExtraSets: 2,
          },
          sets: straight(3, 100, 5, 6),
        }),
        "R-ACC-RANGE",
      ),
    ).toBeUndefined();
  });

  it("加組用完後不再給", () => {
    expect(
      byId(
        run({
          prescription: {
            volumeMode: "capacity",
            defaultSets: 4,
            maxExtraSets: 1,
          },
          sets: straight(5, 105, 5, 7),
        }),
        "R-ACC-RANGE",
      ),
    ).toBeUndefined();
  });

  it("3mrs 即使標成容量課也不加組", () => {
    expect(
      byId(
        run({
          prescription: {
            scheme: "3mrs",
            volumeMode: "capacity",
            isMainLift: false,
            defaultSets: 3,
            maxExtraSets: 2,
            targetRpe: 8,
          },
          sets: [
            logged({ setNo: 1, loadKg: 20, reps: 12, rpe: 6, qualityOk: true }),
            logged({ setNo: 2, loadKg: 20, reps: 12, rpe: 6, qualityOk: true }),
            logged({ setNo: 3, loadKg: 20, reps: 12, rpe: 6, qualityOk: true }),
          ],
        }),
        "R-ACC-RANGE",
      ),
    ).toBeUndefined();
  });
});

describe("下一組建議重量", () => {
  it("超標時用 −3%；拒絕後回到建議起手，準備度不改重量", () => {
    const input = inputOf({
      readinessAvg: 1.5,
      sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 9 })],
    });
    const events = evaluateSession(input);
    expect(recommendedNextSetLoad(input, events)).toBe(97.5);
    expect(recommendedNextSetLoad(input, events, ["R-SD-OVERSHOOT"])).toBe(105);
  });

  it("偏低時用 +3%，且不超過區間上限；拒絕後回到建議起手", () => {
    const input = inputOf({
      sets: [logged({ setNo: 1, loadKg: 100, reps: 5, rpe: 6 })],
    });
    const events = evaluateSession(input);
    expect(recommendedNextSetLoad(input, events)).toBe(102.5);
    expect(recommendedNextSetLoad(input, events, ["R-SD-UNDERSHOOT"])).toBe(105);

    const nearMax = inputOf({
      sets: [logged({ setNo: 1, loadKg: 108, reps: 5, rpe: 6 })],
    });
    expect(recommendedNextSetLoad(nearMax, evaluateSession(nearMax))).toBe(110);
  });

  it("沒有調整時用建議起手", () => {
    const input = inputOf({ sets: [] });
    expect(recommendedNextSetLoad(input, evaluateSession(input))).toBe(105);
  });
});

describe("輔助項 0 kg（自體重無負重）", () => {
  it("不產生百分比建議重量（+3%／進階都算不出來），也不除以零", () => {
    const events = run({
      prescription: { isMainLift: false, exercise: "引體向上", defaultSets: 3, reps: 8, loadRangeMinKg: 0, loadRangeMaxKg: 0, plannedLoadKg: 0, targetRpe: 8 },
      sets: straight(3, 0, 8, 6),
    });
    expect(byId(events, "R-SD-UNDERSHOOT")).toBeUndefined();
    expect(byId(events, "R-B-PLUS2.5")).toBeUndefined();
    expect(byId(events, "R-B-PLUS5")).toBeUndefined();
    expect(byId(events, "R-B-HOLD")).toBeUndefined();
    expect(events.every((e) => e.suggestedLoadKg === null || e.suggestedLoadKg > 0)).toBe(true);
  });
});
