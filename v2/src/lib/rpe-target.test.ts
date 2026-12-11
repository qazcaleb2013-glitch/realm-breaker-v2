import { describe, expect, it } from "vitest";
import { rpeGapResolver, rpeIsPicked, setDateResolver, targetRpeResolver } from "./rpe-target";
import type { Database, Prescription, SetLog } from "./types";

const rx = { id: "rx", dayId: "d", exercise: "低槓深蹲", isMain: true, effort: "rpe", scheme: "topset", targetRpe: 9, backoffRpe: 7.5 } as unknown as Prescription;
const set = (setNo: number, extra: Partial<SetLog> = {}) => ({ id: `s${setNo}`, prescriptionId: "rx", setNo, isWorking: setNo > 2, rpe: 8, at: "2026-12-10T16:30:00Z", ...extra }) as SetLog;

describe("RPE 共用規則", () => {
  it("Top set 用第一組正式組判斷，不被熱身組的 setNo 騙", () => {
    const sets = [set(1), set(2), set(3), set(4)]; // 1、2 是熱身
    const target = targetRpeResolver({ sets });
    expect(target(rx, sets[2])).toBe(9);
    expect(target(rx, sets[3])).toBe(7.5);
  });

  it("一組算在課表那天，不是按下記錄的時間", () => {
    const dateOf = setDateResolver({ days: [{ id: "d", date: "2026-12-10" }], prescriptions: [rx] } as unknown as Database);
    expect(dateOf({ prescriptionId: "rx", at: "2026-12-11T01:00:00Z" })).toBe("2026-12-10");
    expect(dateOf({ prescriptionId: "zz", at: "2026-12-11T01:00:00Z" })).toBe("2026-12-11");
  });

  it("沿用預設的 RPE 不算，舊資料當成自己點的", () => {
    expect(rpeIsPicked({ rpeSource: "default" })).toBe(false);
    expect(rpeIsPicked({ rpeSource: "picked" })).toBe(true);
    expect(rpeIsPicked({})).toBe(true);
  });

  it("RPE 偏差只算主項、正式組、自己點的", () => {
    const sets = [set(1), set(3, { rpe: 9.5 }), set(4, { rpe: 8.5 }), set(5, { rpe: 9, rpeSource: "default" })];
    const gap = rpeGapResolver({ sets });
    expect(gap(rx, sets[0])).toBeNull(); // 熱身
    expect(gap(rx, sets[1])).toBe(0.5); // Top set 9.5 vs 9
    expect(gap(rx, sets[2])).toBe(1); // 回拉 8.5 vs 7.5
    expect(gap(rx, sets[3])).toBeNull(); // 沿用預設
    expect(gap({ ...rx, isMain: false }, sets[1])).toBeNull(); // 輔助項
  });
});
