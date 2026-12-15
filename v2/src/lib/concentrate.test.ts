import { describe, expect, it } from "vitest";
import { concentrateItem } from "./concentrate";
import type { PlanItemInput } from "./plan";

const base: PlanItemInput = {
  exercise: "低槓深蹲", isMain: true, sets: 5, reps: 5, targetRpe: 7, effort: "rpe",
  loadMinKg: 140, loadMaxKg: 145, plannedKg: 142.5, volumeMode: "anchored", maxExtraSets: 0, note: "",
};

describe("排課頁：降組調強度", () => {
  it("主項：少組數、整個區間照 % 往上調，取到級距", () => {
    const r = concentrateItem(base, { drop: 2, ratePct: 3.4, step: 2.5 })!;
    expect(r.item).toMatchObject({ sets: 3, loadMinKg: 145, loadMaxKg: 150, plannedKg: 147.5 });
    expect(r.changes.join("；")).toContain("組數 5 → 3");
    expect(r.changes.join("；")).toContain("140～145 → 145～150 kg");
  });

  it("沒有幅度就加一個級距；幅度太小也至少一個級距", () => {
    expect(concentrateItem(base, { drop: 1, ratePct: null, step: 2.5 })!.item).toMatchObject({ sets: 4, loadMinKg: 142.5, loadMaxKg: 147.5 });
    expect(concentrateItem(base, { drop: 1, ratePct: 0.5, step: 2.5 })!.item.loadMaxKg).toBe(147.5);
  });

  it("Top set 課：調 Top 區間，總組數至少留 2 組（Top＋1 組回拉）", () => {
    const top = { ...base, scheme: "topset" as const, sets: 3, topSetReps: 3, backoffPct: 85 };
    const r = concentrateItem(top, { drop: 3, ratePct: 2, step: 2.5 })!;
    expect(r.item.sets).toBe(2);
    expect(r.item.backoffPct).toBe(85);
    expect(r.changes[0]).toContain("含 Top");
  });

  it("輔助項：RPE +0.5、RIR 少 1 下、MRS 只降組；不能動就不給", () => {
    const acc = { ...base, isMain: false, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, sets: 3 };
    expect(concentrateItem(acc, { drop: 1, ratePct: null, step: 2.5 })!.item).toMatchObject({ sets: 2, targetRpe: 7.5 });
    expect(concentrateItem({ ...acc, effort: "rir", targetRir: 2, targetRpe: 8 }, { drop: 1, ratePct: null, step: 2.5 })!.item).toMatchObject({ sets: 2, targetRir: 1, targetRpe: 9 });
    expect(concentrateItem({ ...acc, effort: "mrs", targetRpe: 10 }, { drop: 1, ratePct: null, step: 2.5 })!.item).toMatchObject({ sets: 2, targetRpe: 10 });
    expect(concentrateItem({ ...acc, effort: "mrs", targetRpe: 10, sets: 1 }, { drop: 1, ratePct: null, step: 2.5 })).toBeNull();
  });
});
