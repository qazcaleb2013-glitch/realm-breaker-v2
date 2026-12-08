import { describe, expect, it } from "vitest";
import { alertSig, isUnseen } from "./coach-alerts";

describe("coach alerts", () => {
  it("沒有提醒不算新", () => expect(isUnseen({ id: "a", flags: [] }, {})).toBe(false));
  it("有提醒、沒看過算新", () => expect(isUnseen({ id: "a", flags: ["5 天沒練"] }, {})).toBe(true));
  it("內容一樣（順序不同）算看過", () => {
    const seen = { a: alertSig({ id: "a", flags: ["x", "y"] }) };
    expect(isUnseen({ id: "a", flags: ["y", "x"] }, seen)).toBe(false);
  });
  it("多了新狀況又變成新的", () => {
    const seen = { a: alertSig({ id: "a", flags: ["x"] }) };
    expect(isUnseen({ id: "a", flags: ["x", "肩膀 持續不適 3 天"] }, seen)).toBe(true);
  });
});
