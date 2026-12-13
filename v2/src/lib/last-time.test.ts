import { describe, expect, it } from "vitest";
import { lastTimeFor, reviewLastWeek } from "./last-time";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });

function seed() {
  const db = empty();
  const day = (id: string, date: string, title = "") => db.days.push({ id, studentId: "s", date, title, weekNo: 1, isD2: false });
  const rx = (id: string, dayId: string, exercise: string, isMain: boolean, over: Record<string, unknown> = {}) =>
    db.prescriptions.push({ id, dayId, studentId: "s", order: 0, exercise, isMain, sets: 3, reps: 8, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "", ...over } as never);
  let n = 0;
  const set = (rxId: string, kg: number, reps: number, extra: Record<string, unknown> = {}) =>
    db.sets.push({ id: `x${n++}`, prescriptionId: rxId, studentId: "s", setNo: n, isWorking: true, loadKg: kg, reps, rpe: 8, note: "", at: `t${n}`, ...extra } as never);
  day("d1", "2026-11-23", "下肢"); day("d2", "2026-11-25", "上肢"); day("d3", "2026-12-02", "上肢");
  rx("a", "d1", "腿推", false, { effort: "mrs" }); rx("b", "d2", "引體向上", false, { effort: "rir", targetRir: 2 }); rx("c", "d3", "引體向上", false, { effort: "rir", targetRir: 2 });
  set("a", 150, 10, { mrs: true, rpe: 10 }); set("a", 150, 9, { mrs: false, rpe: 0 });
  set("b", 5, 8, { rir: 2, rpe: 8 });
  return db;
}

describe("lastTimeFor", () => {
  it("同動作、日期較早、有記錄的最近一天", () => {
    const r = lastTimeFor(seed(), "s", "引體向上", "2026-12-02");
    expect(r?.date).toBe("2026-11-25");
    expect(r?.label).toBe("D2"); // 該週第 2 個訓練日（不綁星期幾）；沒有週期時只有 D
    expect(r?.sets).toEqual([{ loadKg: 5, reps: 8, rpe: 8, rir: 2, mrs: null, isWorking: true }]);
  });
  it("今天這堂（還沒記錄）不算，沒有更早的紀錄就是 null", () => {
    expect(lastTimeFor(seed(), "s", "引體向上", "2026-11-25")).toBeNull();
    expect(lastTimeFor(seed(), "s", "硬舉", "2026-12-02")).toBeNull();
  });
  it("MRS 紀錄帶出有沒有到技術力竭", () => {
    const r = lastTimeFor(seed(), "s", "腿推", "2026-12-02")!;
    expect(r.sets.map((s) => s.mrs)).toEqual([true, false]);
  });
});

describe("reviewLastWeek", () => {
  it("回顧上一個日曆週的每一天與學員記錄", () => {
    const r = reviewLastWeek(seed(), "s", "2026-12-02");
    expect(r.weekStart).toBe("2026-11-23");
    expect(r.days.map((d) => d.title)).toEqual(["下肢", "上肢"]);
    expect(r.days[0].items[0]).toMatchObject({ exercise: "腿推", effort: "mrs", logged: [{ loadKg: 150 }, { loadKg: 150 }] });
    expect(r.days[1].items[0]).toMatchObject({ effort: "rir", targetRir: 2 });
  });
});
