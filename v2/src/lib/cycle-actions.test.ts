import { describe, expect, it } from "vitest";
import { copyWeekForward, extendCycle } from "./cycle-actions";
import { isLastCycleWeek, newCyclePrefill } from "./cycles";
import type { Database } from "./types";

const empty = (): Database => ({
  users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [],
  adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
});

/** W1/1 週期（2026-12-14 週一），D1 深蹲、D2 臥推。 */
function seed(): Database {
  const db = empty();
  db.students.push({ id: "s", coachId: "coach", name: "維軒", active: true, coachNote: "" });
  db.cycles.push({
    id: "c", studentId: "s", name: "橋接", startWeek: "2026-12-14", weeks: 1,
    progression: { stepRangePct: { squat: [0, 2.5], bench: [0, 2.5], deadlift: [0, 2.5] } },
  });
  db.days.push(
    { id: "d1", studentId: "s", date: "2026-12-14", title: "下肢", weekNo: 1, isD2: false },
    { id: "d2", studentId: "s", date: "2026-12-16", title: "", weekNo: 1, isD2: false },
  );
  const rx = (id: string, dayId: string, exercise: string, load: number) => ({
    id, dayId, studentId: "s", order: 0, exercise, isMain: true, sets: 4, reps: 5,
    targetRpe: 7.5, effort: "rpe" as const, loadMinKg: load, loadMaxKg: load + 7.5,
    plannedKg: load + 3.75, volumeMode: "anchored" as const, maxExtraSets: 0, note: "",
    scheme: "straight" as const, warmup: "",
  });
  db.prescriptions.push(rx("rx1", "d1", "深蹲", 120), rx("rx2", "d2", "臥推", 80));
  return db;
}

describe("isLastCycleWeek", () => {
  it("W1/1 是最後一週，W1/4 不是", () => {
    expect(isLastCycleWeek(1, 1)).toBe(true);
    expect(isLastCycleWeek(4, 4)).toBe(true);
    expect(isLastCycleWeek(1, 4)).toBe(false);
    expect(isLastCycleWeek(3, 4)).toBe(false);
  });
});

describe("newCyclePrefill", () => {
  it("沿用目前週期名稱、總週數與推進區間", () => {
    const prog = { stepRangePct: { squat: [0, 2.5] as [number, number], bench: [0, 5] as [number, number], deadlift: [-2.5, 0] as [number, number] } };
    expect(newCyclePrefill({ name: "橋接", weeks: 6, progression: prog }))
      .toEqual({ name: "橋接（新週期）", weeks: 6, progression: prog });
  });
  it("沒有週期時給空白名稱與預設 4 週", () => {
    expect(newCyclePrefill(null)).toEqual({ name: "", weeks: 4 });
  });
});

describe("extendCycle", () => {
  it("總週數 +1 並複製本週訓練日與動作到新一週", () => {
    const db = seed();
    const r = extendCycle(db, "coach", "s", "c", "2026-12-14");
    expect(r.error).toBeUndefined();
    expect(r).toMatchObject({ saved: 2, week: "2026-12-21", weeks: 2 });
    expect(db.cycles[0].weeks).toBe(2);
    const newDays = db.days.filter((d) => d.date >= "2026-12-21").sort((a, b) => a.date.localeCompare(b.date));
    expect(newDays.map((d) => [d.date, d.title, d.weekNo])).toEqual([
      ["2026-12-21", "下肢", 2],
      ["2026-12-23", "", 2],
    ]);
    const newRx = db.prescriptions.filter((p) => newDays.some((d) => d.id === p.dayId));
    expect(newRx.map((p) => [p.exercise, p.loadMinKg, p.loadMaxKg])).toEqual([
      ["深蹲", 120, 127.5],
      ["臥推", 80, 87.5],
    ]);
    // 原本那週不動
    expect(db.days.filter((d) => d.date < "2026-12-21")).toHaveLength(2);
  });

  it("本週沒課表也照樣延長，新週是空的", () => {
    const db = seed();
    db.days = []; db.prescriptions = [];
    const r = extendCycle(db, "coach", "s", "c", "2026-12-14");
    expect(r).toMatchObject({ saved: 0, week: "2026-12-21", weeks: 2 });
    expect(db.cycles[0].weeks).toBe(2);
  });

  it("不是最後一週、別的教練、下一週已有週期時擋下且不改資料", () => {
    const db = seed();
    db.cycles[0].weeks = 4;
    expect(extendCycle(db, "coach", "s", "c", "2026-12-14").error).toContain("最後一週");
    expect(db.cycles[0].weeks).toBe(4);

    const db2 = seed();
    expect(extendCycle(db2, "other-coach", "s", "c", "2026-12-14").status).toBe(404);
    expect(db2.cycles[0].weeks).toBe(1);

    const db3 = seed();
    db3.cycles.push({ id: "c2", studentId: "s", name: "強度期", startWeek: "2026-12-21", weeks: 4 });
    expect(extendCycle(db3, "coach", "s", "c", "2026-12-14").status).toBe(409);
    expect(db3.cycles[0].weeks).toBe(1);
    expect(db3.days).toHaveLength(2);
  });
});

describe("copyWeekForward 只補空的天（fillEmpty）", () => {
  /** 下一週（12/21）已經排好週一、而且週一深蹲已經有學員紀錄。 */
  function withNextWeek(): Database {
    const db = seed();
    db.cycles[0].weeks = 2;
    db.days.push({ id: "n1", studentId: "s", date: "2026-12-21", title: "改過的下肢", weekNo: 2, isD2: false, studentNote: "膝蓋還好" });
    db.prescriptions.push({
      id: "nrx1", dayId: "n1", studentId: "s", order: 0, exercise: "前蹲", isMain: true, sets: 3, reps: 3,
      targetRpe: 8, effort: "rpe", loadMinKg: 100, loadMaxKg: 105, plannedKg: 102.5, volumeMode: "anchored", maxExtraSets: 0, note: "", scheme: "straight", warmup: "",
    });
    db.sets.push({ id: "set1", prescriptionId: "nrx1", studentId: "s", setNo: 1, loadKg: 100, reps: 3, rpe: 8, isWorking: true, note: "", at: "2026-12-21T01:00:00Z" } as Database["sets"][number]);
    return db;
  }

  it("這週有課但沒帶 fillEmpty：照舊不複製", () => {
    const db = withNextWeek();
    expect(copyWeekForward(db, "s", "2026-12-21", 2).status).toBe(409);
  });

  it("只補上一週有、這週還空著的天；已排好的天和學員紀錄完全不動", () => {
    const db = withNextWeek();
    const r = copyWeekForward(db, "s", "2026-12-21", 2, { fillEmpty: true });
    expect(r).toEqual({ saved: 1 });
    const mon = db.days.find((d) => d.date === "2026-12-21")!;
    expect(mon).toMatchObject({ id: "n1", title: "改過的下肢", studentNote: "膝蓋還好" });
    expect(db.prescriptions.filter((p) => p.dayId === "n1").map((p) => p.exercise)).toEqual(["前蹲"]);
    expect(db.sets.map((s) => s.id)).toEqual(["set1"]);
    const wed = db.days.find((d) => d.date === "2026-12-23")!;
    expect(db.prescriptions.filter((p) => p.dayId === wed.id).map((p) => p.exercise)).toEqual(["臥推"]);
  });

  it("上一週有課的天這週都排好了：不做任何事並說明", () => {
    const db = withNextWeek();
    copyWeekForward(db, "s", "2026-12-21", 2, { fillEmpty: true });
    const before = JSON.stringify(db);
    const r = copyWeekForward(db, "s", "2026-12-21", 2, { fillEmpty: true });
    expect(r.status).toBe(409);
    expect(JSON.stringify(db)).toBe(before);
  });
});
