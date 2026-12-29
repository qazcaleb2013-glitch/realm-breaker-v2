import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { studentFatigue, teamFatigue } from "./fatigue";
import type { Database } from "./types";

const WEEK = "2026-12-28";
const empty = (): Database => ({
  users: [], coaches: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
  students: [{ id: "s", coachId: "c", name: "甲", active: true, coachNote: "" }],
});

function week(db: Database, ws: string, o: { load: number; sets: number; rpe: number; target?: number; sessionRpe?: number }) {
  const id = `d-${ws}`;
  db.days.push({ id, studentId: "s", date: ws, title: "", weekNo: 1, isD2: false, sessionRpe: o.sessionRpe ?? null });
  db.prescriptions.push({ id: `p-${ws}`, dayId: id, studentId: "s", order: 0, exercise: "深蹲", isMain: true, sets: o.sets, reps: 5, targetRpe: o.target ?? 7, loadMinKg: o.load, loadMaxKg: o.load, plannedKg: o.load, volumeMode: "anchored", maxExtraSets: 0, note: "" });
  for (let i = 0; i < o.sets; i++) db.sets.push({ id: `${ws}-${i}`, prescriptionId: `p-${ws}`, studentId: "s", setNo: i + 1, isWorking: true, loadKg: o.load, reps: 5, rpe: o.rpe, note: "", at: `${ws}T02:00:00Z` });
}
const history = (db: Database, rpe: number) => { for (let k = 1; k <= 4; k++) week(db, addDays(WEEK, -7 * k), { load: 100, sets: 4, rpe, sessionRpe: 7 }); };

describe("整體疲勞：和自己前 4 週比", () => {
  it("跟平常一樣 → 正常", () => {
    const db = empty(); history(db, 7); week(db, WEEK, { load: 100, sets: 4, rpe: 7, sessionRpe: 7 });
    expect(studentFatigue(db, "s", "甲", WEEK)).toMatchObject({ level: "ok", reasons: [] });
  });
  it("他本來就都高目標 1 級，這週一樣就不算", () => {
    const db = empty(); history(db, 8); week(db, WEEK, { load: 100, sets: 4, rpe: 8 });
    expect(studentFatigue(db, "s", "甲", WEEK).level).toBe("ok");
  });
  it("RPE 變高、噸位也是近期最高 → 偏累", () => {
    const db = empty(); history(db, 7); week(db, WEEK, { load: 100, sets: 6, rpe: 8.5 });
    const r = studentFatigue(db, "s", "甲", WEEK);
    expect(r.level).toBe("tired");
    expect(r.reasons.join()).toContain("主項 RPE");
    expect(r.reasons.join()).toContain("總噸位 3000 kg");
  });
  it("只有一個訊號 → 留意；沒紀錄 → 沒紀錄", () => {
    const db = empty(); history(db, 7); week(db, WEEK, { load: 100, sets: 4, rpe: 7 });
    db.pains = [{ id: "x", studentId: "s", date: WEEK, area: "lowerBack", side: null, level: 4, note: "", createdAt: "" }];
    expect(studentFatigue(db, "s", "甲", WEEK)).toMatchObject({ level: "watch", reasons: ["不適：下背 4/10"] });
    expect(teamFatigue(empty(), "c", WEEK).counts).toEqual({ tired: 0, watch: 0, ok: 0, none: 1 });
  });
});
