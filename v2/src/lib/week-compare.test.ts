import { describe, expect, it } from "vitest";
import { compareWeek } from "./week-compare";
import type { Database, Prescription } from "./types";

const PREV2 = "2026-12-14", PREV = "2026-12-21", NEXT = "2026-12-28";
const db = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
let n = 0;
function add(d: Database, date: string, o: Partial<Prescription> & { exercise: string; sets: number }, done: [number, number][] = []) {
  if (!d.days.some((x) => x.id === date)) d.days.push({ id: date, studentId: "s", date, title: "", weekNo: 1, isD2: false });
  const id = `p${n++}`;
  d.prescriptions.push({ id, dayId: date, studentId: "s", order: n, isMain: false, reps: 10, targetRpe: 8, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "", ...o });
  done.forEach(([loadKg, reps], i) => d.sets.push({ id: `${id}-${i}`, prescriptionId: id, studentId: "s", setNo: i + 1, isWorking: true, loadKg, reps, rpe: 8, note: "", at: "" }));
}

describe("排完和前一週比", () => {
  const d = db();
  add(d, PREV2, { exercise: "啞鈴划船", sets: 3 }, [[25, 10]]);
  add(d, PREV2, { exercise: "引體", sets: 3 }, [[0, 6]]);
  add(d, PREV2, { exercise: "啞鈴肩推", sets: 3 }, [[20, 10]]);
  add(d, PREV, { exercise: "深蹲", sets: 4, reps: 5, isMain: true, plannedKg: 100 });
  add(d, PREV, { exercise: "啞鈴划船", sets: 3 }, [[27.5, 10]]);
  add(d, PREV, { exercise: "引體", sets: 3 }, [[0, 8]]);
  add(d, PREV, { exercise: "啞鈴肩推", sets: 3 }, [[17.5, 10]]);
  add(d, NEXT, { exercise: "深蹲", sets: 5, reps: 5, isMain: true, plannedKg: 100 });
  add(d, NEXT, { exercise: "啞鈴划船", sets: 4 });
  add(d, NEXT, { exercise: "引體", sets: 3 });
  add(d, NEXT, { exercise: "啞鈴肩推", sets: 3 });
  add(d, NEXT, { exercise: "負重走路", sets: 2 });
  const c = compareWeek(d, "s", NEXT);

  it("總組數和容量：主項用排的重量，輔助項用實際做過的", () => {
    expect(c.prev).toEqual({ sets: 13, volumeKg: 2000 + 825 + 525, mainSets: 4, mainVolumeKg: 2000 });
    expect(c.now).toEqual({ sets: 17, volumeKg: 2500 + 1100 + 525, mainSets: 5, mainVolumeKg: 2500 });
    expect(c.noWeight).toEqual(expect.arrayContaining(["引體", "負重走路"]));
  });
  it("輔助項分類的組數和進退；自重比次數", () => {
    const row = (p: string) => c.patterns.find((x) => x.pattern === p)!;
    expect(row("hpull")).toMatchObject({ sets: 4, prevSets: 3, moves: [{ name: "啞鈴划船", trend: "up", from: 25, to: 27.5 }] });
    expect(row("vpull").moves[0]).toMatchObject({ trend: "up", unit: "次", from: 6, to: 8 });
    expect(row("vpush").moves[0]).toMatchObject({ trend: "down", from: 20, to: 17.5 });
    expect(row("core")).toMatchObject({ sets: 0, prevSets: 0, moves: [] });
    expect(c.unknown).toEqual(["負重走路"]);
  });
});
