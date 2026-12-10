import { describe, expect, it } from "vitest";
import { dayTiming, mmss, restStat } from "@/lib/session-timing";
import type { Database } from "@/lib/types";

const set = (id: string, rx: string, at: string, isWorking = true) => ({ id, prescriptionId: rx, studentId: "s", setNo: 1, isWorking, loadKg: 50, reps: 10, rpe: 7, note: "", at });
const db = (sets: ReturnType<typeof set>[]) => ({ prescriptions: [{ id: "m", dayId: "d" }, { id: "a", dayId: "d" }], sets } as unknown as Database);

describe("dayTiming", () => {
  it("從第一組正式組算到最後一組，熱身不算起點", () => {
    const t = dayTiming(db([set("w", "m", "2026-12-08T09:50:00Z", false), set("1", "m", "2026-12-08T10:00:00Z"), set("2", "a", "2026-12-08T10:10:00Z")]), "d");
    expect(t?.minutes).toBe(10);
    expect(t?.startAt).toBe("2026-12-08T10:00:00Z");
  });
  it("S6：超過 15 分鐘的間隔視為中斷，不計入時長", () => {
    const t = dayTiming(db([set("1", "m", "2026-12-08T10:00:00Z"), set("2", "a", "2026-12-08T10:45:00Z")]), "d");
    expect(t?.minutes).toBe(0);
    expect(t?.hasBreak).toBe(true);
  });
  it("只有熱身或只有一組就沒有時長", () => {
    expect(dayTiming(db([set("w", "m", "2026-12-08T09:50:00Z", false)]), "d")).toBeNull();
    expect(dayTiming(db([set("1", "m", "2026-12-08T10:00:00Z")]), "d")).toBeNull();
  });
  it("壞掉的時間欄位被略過", () => {
    expect(dayTiming(db([set("1", "m", ""), set("2", "m", "2026-12-08T10:00:00Z"), set("3", "m", "2026-12-08T10:10:00Z")]), "d")?.minutes).toBe(10);
  });
});

describe("restStat", () => {
  it("輔助項間隔太長會標示，主項不標", () => {
    const sets = [set("1", "a", "2026-12-08T10:00:00Z"), set("2", "a", "2026-12-08T10:04:30Z"), set("3", "a", "2026-12-08T10:06:00Z"),
      set("4", "m", "2026-12-08T10:10:00Z"), set("5", "m", "2026-12-08T10:15:00Z")];
    const a = restStat(db(sets), "a", false)!;
    expect(a.gaps).toEqual([270, 90]);
    expect(a.maxSec).toBe(270);
    expect(a.long).toBe(true);
    expect(restStat(db(sets), "m", true)!.long).toBe(false);
  });
  it("短間隔不標、超過 15 分鐘視為中斷、少於兩組沒資料", () => {
    expect(restStat(db([set("1", "a", "2026-12-08T10:00:00Z"), set("2", "a", "2026-12-08T10:01:30Z")]), "a", false)!.long).toBe(false);
    expect(restStat(db([set("1", "a", "2026-12-08T10:00:00Z"), set("2", "a", "2026-12-08T10:30:00Z")]), "a", false)).toBeNull();
    expect(restStat(db([set("1", "a", "2026-12-08T10:00:00Z")]), "a", false)).toBeNull();
  });
  it("mmss 格式", () => { expect(mmss(95)).toBe("1:35"); });
});
