import { describe, expect, it } from "vitest";
import { loadRangeHint, parseSetForm, setFieldError } from "./set-input";

describe("setFieldError", () => {
  const ok = {
    setNo: 1,
    loadKg: 100,
    reps: 5,
    rpe: 8,
    note: "",
    requireQuality: false,
    qualityOk: null,
    checkSetNo: true,
  };

  it("接受半級 RPE 與正常重量次數", () => {
    expect(setFieldError(ok)).toBeNull();
    expect(setFieldError({ ...ok, rpe: 7.5 })).toBeNull();
  });

  it("用中文說明不合法的欄位", () => {
    expect(setFieldError({ ...ok, loadKg: 0 })).toMatch(/重量/);
    expect(setFieldError({ ...ok, reps: 1.5 })).toMatch(/次數/);
    expect(setFieldError({ ...ok, rpe: 8.2 })).toMatch(/RPE/);
    expect(setFieldError({ ...ok, rpe: 10.5 })).toMatch(/1–10/);
    expect(setFieldError({ ...ok, setNo: 0 })).toBe("組號不正確");
    expect(setFieldError({ ...ok, note: "啊".repeat(301) })).toMatch(/300/);
    expect(setFieldError({ ...ok, requireQuality: true, qualityOk: null })).toMatch(/動作品質/);
  });

  it("錯誤句子不含英文狀態碼", () => {
    const messages = [
      setFieldError({ ...ok, loadKg: null }),
      setFieldError({ ...ok, reps: null }),
      setFieldError({ ...ok, rpe: null }),
      setFieldError({ ...ok, requireQuality: true, qualityOk: null }),
    ];
    for (const message of messages) {
      expect(message).toBeTruthy();
      expect(message).not.toMatch(/rejected_|pending_|error/i);
    }
  });
});

describe("parseSetForm", () => {
  it("把表單字串轉成可送出的數字", () => {
    const parsed = parseSetForm({
      load: "102.5",
      reps: "3",
      rpe: "8.5",
      note: "  速度還在  ",
      isWorkingSet: true,
      qualityOk: true,
      scheme: "standard",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        loadKg: 102.5,
        reps: 3,
        rpe: 8.5,
        note: "速度還在",
        isWorkingSet: true,
        qualityOk: null,
      },
    });
  });

  it("3mrs 保留動作品質", () => {
    const parsed = parseSetForm({
      load: "80",
      reps: "8",
      rpe: "9",
      note: "",
      isWorkingSet: true,
      qualityOk: false,
      scheme: "3mrs",
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.qualityOk).toBe(false);
  });

  it("空重量不會送出", () => {
    const parsed = parseSetForm({
      load: "",
      reps: "5",
      rpe: "8",
      note: "",
      isWorkingSet: true,
      qualityOk: null,
      scheme: "standard",
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/重量/);
  });
});

describe("loadRangeHint", () => {
  it("區間內不提醒", () => {
    expect(loadRangeHint(100, 90, 110)).toBeNull();
  });

  it("超出區間只提醒、不使用英文代碼", () => {
    expect(loadRangeHint(80, 90, 110)).toMatch(/低於教練建議/);
    expect(loadRangeHint(120, 90, 110)).toMatch(/高於教練建議/);
    expect(loadRangeHint(0, 90, 110)).toBeNull();
  });
});
