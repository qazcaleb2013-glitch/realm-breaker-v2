import { describe, expect, it } from "vitest";
import { buildSetPlan } from "./set-plan";
import type { Prescription } from "./types";

const rx = (over: Partial<Prescription>): Prescription => ({
  id: "rx", dayId: "d", studentId: "s", order: 0, exercise: "低槓深蹲", isMain: true,
  sets: 4, reps: 5, targetRpe: 7.5, effort: "rpe", loadMinKg: 120, loadMaxKg: 127.5,
  plannedKg: 123.75, volumeMode: "anchored", maxExtraSets: 0, note: "", scheme: "straight",
  ...over,
});
const done = (setNo: number, loadKg: number, reps = 5) => ({ setNo, isWorking: true, loadKg, reps });

describe("buildSetPlan", () => {
  it("計畫列組數與處方一致，一次列出全部組的區間、次數、目標 RPE", () => {
    const rows = buildSetPlan(rx({}), []);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.setNo)).toEqual([1, 2, 3, 4]);
    expect(rows[0]).toMatchObject({
      roleLabel: null,
      status: "current",
      loadLabel: "120 至 127.5 kg",
      repsLabel: "5 下",
      effortLabel: "目標 RPE 7.5",
    });
    expect(rows.slice(1).every((r) => r.status === "todo" && r.loadLabel === "120 至 127.5 kg")).toBe(true);
  });

  it("已完成組顯示實際重量打勾、當前組高亮、待做組顯示計畫；熱身組不算", () => {
    const rows = buildSetPlan(rx({}), [
      { setNo: 1, isWorking: false, loadKg: 60, reps: 5 },
      done(1, 125),
      done(2, 122.5, 4),
    ]);
    expect(rows[0]).toMatchObject({ status: "done", loadLabel: "125 kg", repsLabel: "5 下" });
    expect(rows[1]).toMatchObject({ status: "done", loadLabel: "122.5 kg", repsLabel: "4 下" });
    expect(rows[2].status).toBe("current");
    expect(rows[3].status).toBe("todo");
  });

  it("頂組＋回拉組：未做頂組時依頂組區間估算回拉重量，做完依實際頂組計算，並支援教練級距", () => {
    const top = rx({
      exercise: "傳統硬舉",
      scheme: "topset",
      topSetReps: 5,
      reps: 6,
      backoffPct: 65,
      targetRpe: 6.5,
      backoffRpe: 7,
      loadMinKg: 185,
      loadMaxKg: 195,
      plannedKg: 190,
      sets: 4,
    });
    const before = buildSetPlan(top, []);
    expect(before[0]).toMatchObject({
      roleLabel: "頂組",
      loadLabel: "185 至 195 kg",
      repsLabel: "5 下",
      effortLabel: "目標 RPE 6.5",
    });
    expect(before[1]).toMatchObject({
      roleLabel: "回拉 1",
      loadLabel: "約 120 至 127.5 kg（頂組的 65%）",
      repsLabel: "6 下",
      effortLabel: "目標 RPE 7",
    });

    const after = buildSetPlan(top, [done(1, 190, 5)]);
    expect(after[0]).toMatchObject({ status: "done", roleLabel: "頂組", loadLabel: "190 kg" });
    expect(after[1]).toMatchObject({
      status: "current",
      roleLabel: "回拉 1",
      loadLabel: "約 122.5 kg（頂組的 65%）",
    });

    const customStep = buildSetPlan(
      rx({ scheme: "topset", topSetReps: 3, backoffPct: 85, backoffRpe: 7, sets: 4 }),
      [done(1, 140, 3)],
      1.25,
    );
    expect(customStep[1].loadLabel).toBe("約 118.75 kg（頂組的 85%）");
  });

  it("輔助項沒設重量顯示自選；多做的組也列出來", () => {
    const acc = rx({ isMain: false, exercise: "引體向上", sets: 3, reps: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0 });
    const rows = buildSetPlan(acc, [done(1, 0, 8), done(2, 0, 8), done(3, 0, 7), done(4, 0, 6)]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ status: "done", loadLabel: "0 kg" });
    expect(buildSetPlan(acc, [])[0].loadLabel).toBe("自選重量");
  });
});
