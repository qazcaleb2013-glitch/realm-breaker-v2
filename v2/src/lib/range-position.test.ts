import { describe, expect, it } from "vitest";
import { rangePosition } from "./range-position";

describe("rangePosition", () => {
  it("區間 100–110：100 是下緣、105 是中段、110 是上緣", () => {
    expect(rangePosition(100, 100, 110)).toMatchObject({ pct: 0, zone: "low" });
    expect(rangePosition(105, 100, 110)).toMatchObject({ pct: 50, zone: "mid" });
    expect(rangePosition(110, 100, 110)).toMatchObject({ pct: 100, zone: "high" });
  });
  it("三等分：低段、中段、高段", () => {
    expect(rangePosition(102, 100, 110)?.zone).toBe("low");
    expect(rangePosition(106, 100, 110)?.zone).toBe("mid");
    expect(rangePosition(109, 100, 110)?.zone).toBe("high");
  });
  it("區間外也能標示：低於、超出（位置夾在 0 / 100）", () => {
    expect(rangePosition(95, 100, 110)).toMatchObject({ pct: 0, zone: "below", label: "低於區間" });
    expect(rangePosition(115, 100, 110)).toMatchObject({ pct: 100, zone: "above", label: "超過進度" });
  });
  it("沒有區間（寬度 0 或沒設）就沒有位置", () => {
    expect(rangePosition(100, 100, 100)).toBeNull();
    expect(rangePosition(50, 0, 0)).toBeNull();
    expect(rangePosition(NaN, 100, 110)).toBeNull();
  });
});
