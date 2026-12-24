import { describe, expect, it } from "vitest";
import { legacyCoachInbox } from "@/lib/__fixtures__/inbox-legacy";
import { coachInbox } from "@/lib/inbox";
import { addDays, weekStart } from "@/lib/dates";
import type { Database, Day, PainReport, Prescription, SetLog } from "@/lib/types";

const TODAY = "2026-12-20";
const NOW = "2026-12-20T08:00:00.000Z";

function rngOf(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

/** 多位學員、兩位教練的隨機資料，每種待辦（RPE 偏高、疼痛、PR、提問、感覺、停滯、比賽、排課、減量）都會出現。 */
function randomDb(seed: number): Database {
  const rnd = rngOf(seed);
  const db: Database = {
    users: [], coaches: [{ id: "c1", name: "A" }, { id: "c2", name: "B" }], students: [], days: [], prescriptions: [], sets: [],
    adjustments: [], readiness: [], threads: [], cycles: [], videos: [], prs: [], pains: [], competitions: [], inboxDone: [],
  };
  const monday = weekStart(TODAY);
  for (let i = 0; i < 14; i++) {
    const id = `s${i}`;
    db.students.push({ id, coachId: i % 5 === 4 ? "c2" : "c1", name: `學員${i}`, active: i % 7 !== 6, coachNote: "" });
    db.cycles.push({ id: `cy${i}`, studentId: id, name: "週期", startWeek: addDays(monday, -7 * 6), weeks: 10 });
    for (let w = -5; w <= (i % 2 ? 1 : 0); w++) {
      for (let k = 0; k < 3; k++) {
        const date = addDays(monday, 7 * w + k * 2);
        const past = date < TODAY && rnd() > 0.1;
        const day: Day = { id: `d${i}-${w}-${k}`, studentId: id, date, title: "", weekNo: w + 6, isD2: false };
        if (past && rnd() > 0.2) { day.completedAt = `${date}T10:00:00.000Z`; day.feeling = 1 + Math.floor(rnd() * 5); }
        db.days.push(day);
        for (let o = 0; o < 3; o++) {
          const rx: Prescription = {
            id: `p${i}-${w}-${k}-${o}`, dayId: day.id, studentId: id, order: o, exercise: ["深蹲", "臥推", "硬舉"][(k + o) % 3],
            isMain: o < 2, sets: 3, reps: 5, targetRpe: 7, loadMinKg: 90, loadMaxKg: 100, plannedKg: 95, volumeMode: "anchored", maxExtraSets: 0, note: "",
            ...(o === 1 && rnd() > 0.7 ? { effort: "rir" as const } : {}),
          };
          db.prescriptions.push(rx);
          if (!past && rnd() > 0.5) continue;
          const n = Math.floor(rnd() * 5);
          for (let m = 1; m <= n; m++) {
            const set: SetLog = {
              id: `set${db.sets.length}`, prescriptionId: rx.id, studentId: id, setNo: m, isWorking: rnd() > 0.1, loadKg: 90 + Math.floor(rnd() * 20),
              reps: 5, rpe: 6 + Math.floor(rnd() * 8) / 2, note: "", at: `${date}T0${m}:${10 + Math.floor(rnd() * 40)}:00.000Z`,
              ...(rnd() > 0.9 ? { substitute: "別的" } : {}),
            };
            db.sets.push(set);
          }
        }
      }
    }
    for (let d = 0; d < 7; d++) {
      if (rnd() > 0.4) db.readiness.push({ id: `r${i}-${d}`, studentId: id, date: addDays(TODAY, -d), sleepHours: 4 + rnd() * 4, hrv: 40 + rnd() * 30, restingHr: 55, gripKg: null, steps: null, bodyweightKg: null, soreness: 1 + Math.floor(rnd() * 5), stress: 1 + Math.floor(rnd() * 5), mood: 1 + Math.floor(rnd() * 5) });
    }
    if (i % 3 === 0) {
      for (let d = 0; d < 4; d++) {
        const pain: PainReport = { id: `pn${i}-${d}`, studentId: id, date: addDays(TODAY, -d), area: "knee", side: "L", level: 3 + d, note: "", createdAt: NOW };
        db.pains!.push(pain);
      }
    }
    if (i % 2 === 0) db.prs!.push({ id: `pr${i}`, studentId: id, setId: `set${i}`, exercise: "深蹲", kg: 150, reps: 3, prevKg: 145, at: `${addDays(TODAY, -3)}T10:00:00.000Z` } as never);
    if (i % 4 === 0) db.competitions!.push({ id: `cp${i}`, studentId: id, name: "盃賽", date: addDays(TODAY, 10 + i), weightClass: "83", note: "", createdBy: "coach", updatedAt: NOW });
    const nThreads = Math.floor(rnd() * 3);
    for (let t = 0; t < nThreads; t++) db.threads.push({ id: `t${i}-${t}`, studentId: id, authorRole: rnd() > 0.5 ? "student" : "coach", authorName: "x", text: "這是一則留言".repeat(8), at: `${addDays(TODAY, -t)}T09:00:00.000Z` });
  }
  db.inboxDone!.push({ coachId: "c1", key: "pr:pr0", at: NOW });
  return db;
}

describe("coachInbox：索引版輸出和舊的逐位學員全表掃描版完全相同", () => {
  it("多組隨機資料（含 inboxDone 隱藏）項目與順序一致", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const db = randomDb(seed);
      for (const coachId of ["c1", "c2", "nobody"]) {
        const want = legacyCoachInbox(db, coachId, TODAY, NOW);
        const got = coachInbox(db, coachId, TODAY, NOW);
        expect(got).toEqual(want);
        for (const i of got) kinds.add(i.kind);
      }
    }
    // 確定這批資料真的觸發了多種待辦，不是兩邊都空空比較
    expect(kinds.size).toBeGreaterThanOrEqual(6);
  });

  it("不會修改傳進來的資料（凍結的唯讀資料也能跑）", () => {
    const db = randomDb(3);
    const before = JSON.stringify(db);
    const frozen = (function freeze<T>(o: T): T { if (o && typeof o === "object") { Object.values(o).forEach(freeze); Object.freeze(o); } return o; })(structuredClone(db));
    expect(coachInbox(frozen, "c1", TODAY, NOW)).toEqual(legacyCoachInbox(db, "c1", TODAY, NOW));
    expect(JSON.stringify(db)).toBe(before);
  });
});

import { legacyWeeklyProgress } from "@/lib/__fixtures__/analytics-legacy";
import { weeklyProgress } from "@/lib/analytics";

describe("weeklyProgress：索引＋動作庫換算快取版輸出和舊版相同", () => {
  it("多組隨機資料（含替代動作、同名動作）逐位學員一致", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const db = randomDb(seed);
      // 混入替代動作與庫裡有換算比例的變化式名稱，讓換算分支都走到
      db.prescriptions.forEach((p, i) => { if (i % 5 === 0) p.exercise = ["高槓深蹲", "窄握臥推", "羅馬尼亞硬舉", "安全槓深蹲"][i % 4]; });
      let nonEmpty = 0;
      for (const s of db.students) {
        const got = weeklyProgress(db, s.id);
        expect(got).toEqual(legacyWeeklyProgress(db, s.id));
        if (got.length) nonEmpty++;
      }
      expect(nonEmpty).toBeGreaterThan(5);
    }
  });
});
