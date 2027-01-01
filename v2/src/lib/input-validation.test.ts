import { describe, expect, it } from "vitest";
import {
  MRS_EXPLAIN, WEIGHT_STEPS, roundToStep, rpeDefinition, stepLoad, validateCyclePct, validateLoadKg, validateManualMinutes,
  validatePlanTitle, validatePrescriptionLoadKg, validateReps, validateRir, validateRpe, validateSessionMinutes, validateSessionRpe,
} from "./input-validation";

describe("validateLoadKg", () => {
  it("空白不准，不能記成 0 kg", () => {
    expect(validateLoadKg("")).toContain("請填重量");
    expect(validateLoadKg(null)).toContain("請填重量");
    expect(validateLoadKg(undefined)).toContain("請填重量");
  });
  it("主項（預設）0 與負數不行，超過 700 不行", () => {
    expect(validateLoadKg(0)).toContain("大於 0");
    expect(validateLoadKg("0")).toContain("大於 0");
    expect(validateLoadKg(-5)).toContain("不能小於 0");
    expect(validateLoadKg(701)).toContain("700");
  });
  it("輔助項明確輸入 0 可以（自體重無負重），空白仍擋下", () => {
    expect(validateLoadKg(0, { allowZero: true })).toBeUndefined();
    expect(validateLoadKg("0", { allowZero: true })).toBeUndefined();
    expect(validateLoadKg("0.0", { allowZero: true })).toBeUndefined();
    expect(validateLoadKg("", { allowZero: true })).toContain("請填重量");
    expect(validateLoadKg("   ", { allowZero: true })).toContain("請填重量");
    expect(validateLoadKg(null, { allowZero: true })).toContain("請填重量");
    expect(validateLoadKg(-1, { allowZero: true })).toContain("不能小於 0");
    expect(validateLoadKg(701, { allowZero: true })).toContain("700");
  });
  it("伺服器端依 isMain 判斷：輔助項 0 通過、主項 0 擋下", () => {
    expect(validatePrescriptionLoadKg(0, false)).toBeUndefined();
    expect(validatePrescriptionLoadKg(0, true)).toContain("大於 0");
    expect(validatePrescriptionLoadKg(100, true)).toBeUndefined();
    expect(validatePrescriptionLoadKg(-5, false)).toContain("不能小於 0");
  });
  it("字串數字也接受，正常重量通過", () => {
    expect(validateLoadKg("100")).toBeUndefined();
    expect(validateLoadKg(60.5)).toBeUndefined();
    expect(validateLoadKg(700)).toBeUndefined();
  });
  it("非數字擋下", () => {
    expect(validateLoadKg("abc")).toContain("數字");
  });
});

describe("validateReps", () => {
  it("空白不行", () => {
    expect(validateReps("")).toContain("請填次數");
  });
  it("非整數與範圍外不行", () => {
    expect(validateReps(2.5)).toContain("整數");
    expect(validateReps(0)).toContain("1 至 100");
    expect(validateReps(101)).toContain("1 至 100");
  });
  it("1 至 100 的整數通過", () => {
    expect(validateReps(1)).toBeUndefined();
    expect(validateReps("12")).toBeUndefined();
    expect(validateReps(100)).toBeUndefined();
  });
});

describe("validateRpe", () => {
  it("空白不行", () => {
    expect(validateRpe("")).toContain("請選 RPE");
  });
  it("範圍外（0.5 至 3.5、負數或大於 10）與非 0.5 單位不行", () => {
    expect(validateRpe(-1)).toContain("0 或 4 至 10");
    expect(validateRpe(0.5)).toContain("0 或 4 至 10");
    expect(validateRpe(2)).toContain("0 或 4 至 10");
    expect(validateRpe(3.5)).toContain("0 或 4 至 10");
    expect(validateRpe(11)).toContain("0 或 4 至 10");
    expect(validateRpe(8.3)).toContain("0.5");
  });
  it("0 與 4 至 10 的 0.5 單位通過", () => {
    expect(validateRpe(0)).toBeUndefined();
    expect(validateRpe("0")).toBeUndefined();
    expect(validateRpe(4)).toBeUndefined();
    expect(validateRpe(4.5)).toBeUndefined();
    expect(validateRpe(8)).toBeUndefined();
    expect(validateRpe("8.5")).toBeUndefined();
    expect(validateRpe(10)).toBeUndefined();
  });
});

describe("validateRir", () => {
  it("空白不行，非整數與範圍外不行", () => {
    expect(validateRir("")).toContain("請填 RIR");
    expect(validateRir(1.5)).toContain("0 至 10");
    expect(validateRir(-1)).toContain("0 至 10");
    expect(validateRir(11)).toContain("0 至 10");
  });
  it("0 至 10 的整數通過", () => {
    expect(validateRir(0)).toBeUndefined();
    expect(validateRir(2)).toBeUndefined();
    expect(validateRir(10)).toBeUndefined();
  });
});

describe("validateManualMinutes / validatePlanTitle / validateCyclePct", () => {
  it("時長空白與範圍外不行", () => {
    expect(validateManualMinutes("")).toContain("請填");
    expect(validateManualMinutes(0)).toContain("1 至 600");
    expect(validateManualMinutes(601)).toContain("1 至 600");
    expect(validateManualMinutes(90)).toBeUndefined();
  });
  it("排課標題選填，空白可以、太長不行", () => {
    expect(validatePlanTitle("   ")).toBeUndefined();
    expect(validatePlanTitle("上肢技術")).toBeUndefined();
    expect(validatePlanTitle("x".repeat(41))).toContain("太長");
  });
  it("週期百分比限制在 ±20%", () => {
    expect(validateCyclePct("")).toContain("請填");
    expect(validateCyclePct(21)).toContain("-20% 至 20%");
    expect(validateCyclePct(-21)).toContain("-20% 至 20%");
    expect(validateCyclePct(-10)).toBeUndefined();
    expect(validateCyclePct(5)).toBeUndefined();
  });
});

describe("stepLoad / roundToStep（A2：小步進）", () => {
  it("支援 0.5／1／1.25 kg 小步進，不鎖死 2.5", () => {
    expect(stepLoad(100, 0.5, 1)).toBe(100.5);
    expect(stepLoad(100, 1, 1)).toBe(101);
    expect(stepLoad(100, 1.25, 1)).toBe(101.25);
    expect(stepLoad(100, 2.5, 1)).toBe(102.5);
  });
  it("減到 0 就停，不會變負數", () => {
    expect(stepLoad(1, 2.5, -1)).toBe(0);
    expect(stepLoad(0, 0.5, -1)).toBe(0);
  });
  it("roundToStep 把重量對齊步進（比值取到小數 2 位）", () => {
    expect(roundToStep(100, 0.5)).toBe(100);
    expect(roundToStep(100.3, 0.5)).toBe(100.3);
    expect(roundToStep(101.25, 1.25)).toBe(101.25);
  });
});

describe("rpeDefinition / MRS_EXPLAIN（S9：白話定義常駐顯示）", () => {
  it("目標 RPE 旁的白話定義照 RB RTS 量表，剩餘次數放在最後", () => {
    expect(rpeDefinition(8)).toBe("向心階段已無法主動加速，仍保留約 2 至 4 次");
    expect(rpeDefinition(9)).toBe("末次槓速明顯減慢，約剩 1 次");
    expect(rpeDefinition(10)).toBe("完全力竭，沒有任何保留");
    expect(rpeDefinition(7)).not.toContain("還能再做");
  });
  it("半格：介於兩級之間，兩邊的定義各一行", () => {
    expect(rpeDefinition(7.5)).toBe("介於 7 與 8 之間\n7：全力募集時槓速仍可保持快速\n8：向心階段已無法主動加速，仍保留約 2 至 4 次");
    expect(rpeDefinition(9.5).split("\n")[0]).toBe("介於 9 與 10 之間");
  });
  it("MRS 說明講的是技術力竭、動作變形就停", () => {
    expect(MRS_EXPLAIN).toContain("技術力竭");
    expect(MRS_EXPLAIN).toContain("變形");
  });
});

describe("WEIGHT_STEPS（A2：步進選擇器）", () => {
  it("五種步進都在，不鎖死 2.5", () => {
    expect([...WEIGHT_STEPS]).toEqual([0.5, 1, 1.25, 2.5, 5]);
  });
  it("不在步進上時先對齊", () => {
    expect(stepLoad(118.75, 2.5, 1)).toBe(120);
    expect(stepLoad(118.75, 2.5, -1)).toBe(117.5);
  });
});

describe("validateSessionRpe / validateSessionMinutes（「完成課表」驗證）", () => {
  it("單次 RPE 必填且需為 0 或 4 至 10（0.5 為單位），錯誤訊息不含破折號", () => {
    expect(validateSessionRpe(null)).toBe("請選擇單次 RPE（0 或 4 至 10）");
    expect(validateSessionRpe(undefined)).toBe("請選擇單次 RPE（0 或 4 至 10）");
    expect(validateSessionRpe("")).toBe("請選擇單次 RPE（0 或 4 至 10）");
    expect(validateSessionRpe("   ")).toBe("請選擇單次 RPE（0 或 4 至 10）");
    expect(validateSessionRpe(true)).toBe("單次 RPE 需要是數字");
    expect(validateSessionRpe("abc")).toBe("單次 RPE 需要是數字");
    expect(validateSessionRpe(-1)).toBe("單次 RPE 需為 0 或 4 至 10 之間");
    expect(validateSessionRpe(0.5)).toBe("單次 RPE 需為 0 或 4 至 10 之間");
    expect(validateSessionRpe(1)).toBe("單次 RPE 需為 0 或 4 至 10 之間");
    expect(validateSessionRpe(3.5)).toBe("單次 RPE 需為 0 或 4 至 10 之間");
    expect(validateSessionRpe(10.5)).toBe("單次 RPE 需為 0 或 4 至 10 之間");
    expect(validateSessionRpe(7.3)).toBe("單次 RPE 以 0.5 為單位");

    expect(validateSessionRpe(0)).toBeUndefined();
    expect(validateSessionRpe("0")).toBeUndefined();
    expect(validateSessionRpe(4)).toBeUndefined();
    expect(validateSessionRpe(4.5)).toBeUndefined();
    expect(validateSessionRpe(8)).toBeUndefined();
    expect(validateSessionRpe("8.5")).toBeUndefined();
    expect(validateSessionRpe(10)).toBeUndefined();

    for (const bad of [null, true, -1, 0.5, 3.5, 11, 7.3]) {
      expect(validateSessionRpe(bad)).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it("訓練時長必填且需在 1 至 600 分鐘之間，錯誤訊息不含破折號", () => {
    expect(validateSessionMinutes(null)).toBe("請輸入訓練時長（1 至 600 分鐘）");
    expect(validateSessionMinutes("")).toBe("請輸入訓練時長（1 至 600 分鐘）");
    expect(validateSessionMinutes(false)).toBe("訓練時長需要是數字");
    expect(validateSessionMinutes("abc")).toBe("訓練時長需要是數字");
    expect(validateSessionMinutes(0)).toBe("訓練時長需在 1 至 600 分鐘之間");
    expect(validateSessionMinutes(601)).toBe("訓練時長需在 1 至 600 分鐘之間");

    expect(validateSessionMinutes(1)).toBeUndefined();
    expect(validateSessionMinutes("75")).toBeUndefined();
    expect(validateSessionMinutes(600)).toBeUndefined();

    for (const bad of [null, false, 0, 601]) {
      expect(validateSessionMinutes(bad)).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
