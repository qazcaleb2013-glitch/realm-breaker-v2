import { describe, expect, it } from "vitest";
import { coachPlanStatus, planStatusFor } from "./plan-status";
import type { Database } from "./types";

const empty = (): Database => ({ users: [], coaches: [], students: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [] });
let n = 0;
function day(db: Database, sid: string, date: string, withItem = true) {
  const id = `d${n++}`;
  db.days.push({ id, studentId: sid, date, title: "", weekNo: 1, isD2: false });
  if (withItem) db.prescriptions.push({ id: `p${n++}`, dayId: id, studentId: sid, order: 0, exercise: "背蹲", isMain: true, sets: 3, reps: 5, targetRpe: 8, loadMinKg: 100, loadMaxKg: 110, plannedKg: 105, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
}
const THIS = "2026-12-14", NEXT = "2026-12-21";

describe("排課燈號", () => {
  it("下週天數和這週一樣、每天都有動作 → 綠燈", () => {
    const db = empty();
    ["2026-12-14", "2026-12-16", "2026-12-18"].forEach((d) => day(db, "s", d));
    ["2026-12-21", "2026-12-23", "2026-12-25"].forEach((d) => day(db, "s", d));
    const r = planStatusFor(db, "s", "A", NEXT);
    expect(r).toMatchObject({ light: "green", planned: 3, expected: 3, missingDayNos: [], emptyDayNos: [] });
  });
  it("下週只排了 D1、D2，這週有 4 天 → 黃燈，缺 D3、D4", () => {
    const db = empty();
    ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19"].forEach((d) => day(db, "s", d));
    ["2026-12-21", "2026-12-22"].forEach((d) => day(db, "s", d));
    expect(planStatusFor(db, "s", "A", NEXT)).toMatchObject({ light: "yellow", missingDayNos: [3, 4] });
  });
  it("建了一天但沒有動作 → 黃燈，標出那天", () => {
    const db = empty();
    ["2026-12-14", "2026-12-16"].forEach((d) => day(db, "s", d));
    day(db, "s", "2026-12-21"); day(db, "s", "2026-12-23", false);
    expect(planStatusFor(db, "s", "A", NEXT)).toMatchObject({ light: "yellow", emptyDayNos: [2] });
  });
  it("下週完全沒排 → 紅燈；沒有過往課表也只看有沒有排", () => {
    const db = empty();
    day(db, "s", "2026-12-14");
    expect(planStatusFor(db, "s", "A", NEXT).light).toBe("red");
    const fresh = empty();
    day(fresh, "t", "2026-12-22");
    expect(planStatusFor(fresh, "t", "B", NEXT)).toMatchObject({ light: "green", expected: null });
  });
  it("天數往前找到最近有排課的一週（中間空一週也行）", () => {
    const db = empty();
    ["2026-12-07", "2026-12-09", "2026-12-11"].forEach((d) => day(db, "s", d));
    day(db, "s", "2026-12-21");
    expect(planStatusFor(db, "s", "A", NEXT)).toMatchObject({ expected: 3, missingDayNos: [2, 3] });
  });
  it("只列這位教練的在學學員，紅燈排最前面", () => {
    const db = empty();
    db.students.push(
      { id: "a", coachId: "c", name: "排好", active: true, coachNote: "" },
      { id: "b", coachId: "c", name: "沒排", active: true, coachNote: "" },
      { id: "x", coachId: "c", name: "停課", active: false, coachNote: "" },
      { id: "y", coachId: "other", name: "別人", active: true, coachNote: "" },
    );
    day(db, "a", "2026-12-14"); day(db, "a", "2026-12-21");
    day(db, "b", "2026-12-14");
    expect(coachPlanStatus(db, "c", NEXT).map((s) => [s.name, s.light])).toEqual([["沒排", "red"], ["排好", "green"]]);
  });
  it("本週排好了，學員練掉一天也還是排好（不會跳去看下週）", () => {
    const db = empty();
    db.students.push({ id: "s", coachId: "c", name: "練了一天", active: true, coachNote: "" });
    ["2026-12-14", "2026-12-16"].forEach((d) => day(db, "s", d));
    db.sets.push({ id: "z1", prescriptionId: db.prescriptions[0].id, studentId: "s", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: "" });
    expect(coachPlanStatus(db, "c", THIS)[0]).toMatchObject({ week: THIS, light: "green", planned: 2 });
    expect(coachPlanStatus(db, "c", NEXT)[0]).toMatchObject({ week: NEXT, light: "red", expected: 2 });
  });
});
