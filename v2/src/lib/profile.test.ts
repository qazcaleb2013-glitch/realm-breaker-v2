import { describe, expect, it } from "vitest";
import { ageOn, parseProfile } from "@/lib/profile";

describe("profile", () => {
  it("驗證輸入並四捨五入", () => {
    expect(parseProfile({ birthDate: "2000-03-15", heightCm: "165.3", bodyweightKg: 60.04 }, "2026-12-08").value)
      .toEqual({ birthDate: "2000-03-15", heightCm: 165.5, bodyweightKg: 60, trainingSinceYear: null });
    expect(parseProfile({ heightCm: 50 }, "2026-12-08").errors.length).toBe(1);
    expect(parseProfile({ birthDate: "2024-01-01" }, "2026-12-08").errors.length).toBe(1);
  });
  it("年齡依生日是否已過計算", () => {
    expect(ageOn("2000-12-09", "2026-12-08")).toBe(25);
    expect(ageOn("2000-12-08", "2026-12-08")).toBe(26);
  });
});
