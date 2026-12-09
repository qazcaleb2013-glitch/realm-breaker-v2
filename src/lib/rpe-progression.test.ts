import { describe, expect, it } from "vitest";
import { leadingNumber, suggestProgression, type ProgressionSet } from "@/lib/rpe-progression";

const set = (over: Partial<ProgressionSet> = {}): ProgressionSet => ({
  exercise: "低槓深蹲",
  date: "2026-12-03",
  loadKg: 180,
  reps: 5,
  rpe: 8,
  consistent: true,
  ...over,
});

const base = { exercise: "低槓深蹲", reps: "5", rpe: "8", asOf: "2026-12-07" };

describe("leadingNumber", () => {
  it("取開頭數字", () => {
    expect(leadingNumber("5-6")).toBe(5);
    expect(leadingNumber(" 8.5 ")).toBe(8.5);
    expect(leadingNumber("AMRAP")).toBeNull();
    expect(leadingNumber("")).toBeNull();
  });
});

describe("suggestProgression", () => {
  it("同次數同 RPE → 建議重量跟上次一樣", () => {
    const result = suggestProgression({ ...base, history: [set()] });
    expect(result?.loadKg).toBe(180);
    expect(result?.deltaKg).toBe(0);
  });

  it("上次 RPE 比目標低 → 建議加重；比目標高 → 建議減重", () => {
    const easy = suggestProgression({ ...base, history: [set({ rpe: 6.5 })] });
    const hard = suggestProgression({ ...base, history: [set({ rpe: 9.5 })] });
    expect(easy!.loadKg).toBeGreaterThan(180);
    expect(hard!.loadKg).toBeLessThan(180);
  });

  it("單次最多 +5%、−10%，並註明截斷", () => {
    const up = suggestProgression({ ...base, history: [set({ rpe: 5, reps: 3 })], reps: "3", rpe: "9" });
    expect(up!.loadKg).toBeLessThanOrEqual(189);
    expect(up!.flags.some((flag) => flag.includes("最多加"))).toBe(true);
    const down = suggestProgression({ ...base, history: [set({ reps: 1, rpe: 10 })], reps: "5", rpe: "6" });
    expect(down!.loadKg).toBeGreaterThanOrEqual(162);
    expect(down!.flags.some((flag) => flag.includes("最多減"))).toBe(true);
  });

  it("取最近一堂最重的一組當依據，組數決定信心", () => {
    const history = [
      set({ date: "2026-11-30", loadKg: 100 }),
      set({ loadKg: 150, rpe: 6 }),
      set({ loadKg: 180 }),
      set({ loadKg: 170, rpe: 7 }),
    ];
    const result = suggestProgression({ ...base, history });
    expect(result?.basis).toMatchObject({ date: "2026-12-03", loadKg: 180, setsInSession: 3 });
    expect(result?.confidence).toBe("high");
  });

  it("個人修正會帶進推算的 e1RM（同一動作前後比，影響很小）", () => {
    const plain = suggestProgression({ ...base, rpe: "9", history: [set()] });
    const strong = suggestProgression({ ...base, rpe: "9", chartOffset: 3, history: [set()] });
    expect(plain!.loadKg).toBeGreaterThan(180);
    expect(strong!.basis.e1rmKg).toBeLessThan(plain!.basis.e1rmKg);
  });

  it("速度與 RPE 對不上 → 信心 low 並提醒；依據太舊 → 降級", () => {
    const off = suggestProgression({ ...base, history: [set({ consistent: false }), set(), set()] });
    expect(off?.confidence).toBe("low");
    expect(off?.flags.join()).toContain("對不上");
    const stale = suggestProgression({ ...base, asOf: "2026-12-14", history: [set(), set(), set()] });
    expect(stale?.confidence).toBe("medium");
    expect(stale?.flags.join()).toContain("天前");
  });

  it("資料不足就不給建議", () => {
    expect(suggestProgression({ ...base, history: [] })).toBeNull();
    expect(suggestProgression({ ...base, history: [set({ exercise: "暫停蹲" })] })).toBeNull();
    expect(suggestProgression({ ...base, asOf: "2026-12-30", history: [set()] })).toBeNull();
    expect(suggestProgression({ ...base, exercise: "槓鈴划船", history: [set({ exercise: "槓鈴划船" })] })).toBeNull();
    expect(suggestProgression({ ...base, reps: "", history: [set()] })).toBeNull();
    expect(suggestProgression({ ...base, rpe: "", history: [set()] })).toBeNull();
    expect(suggestProgression({ ...base, reps: "15", history: [set()] })).toBeNull();
  });
});

describe("suggestFromContext", () => {
  it("依動作所屬項目帶入個人修正", async () => {
    const { suggestFromContext } = await import("@/lib/rpe-progression");
    const context = { history: [set()], offsets: { squat: 3, bench: 0, deadlift: 0 }, asOf: "2026-12-07" };
    const result = suggestFromContext(context, { exercise: "低槓深蹲", reps: "5", rpe: "8" });
    const plain = suggestFromContext({ ...context, offsets: { squat: 0, bench: 0, deadlift: 0 } }, { exercise: "低槓深蹲", reps: "5", rpe: "8" });
    expect(result!.basis.e1rmKg).toBeLessThan(plain!.basis.e1rmKg);
    expect(suggestFromContext(context, { exercise: "划船", reps: "5", rpe: "8" })).toBeNull();
  });
});
