import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { DIGEST_FILES, buildWeeklyDigest, digestMarkdown } from "./weekly-digest";
import type { Database } from "./types";

/** 本週：2026-12-14（週一）～12-20，算到週六 12-19。 */
const SAT = "2026-12-19";
const WEEK = "2026-12-14";

function emptyDb(): Database {
  return {
    users: [], coaches: [], days: [], prescriptions: [], sets: [], adjustments: [], readiness: [], threads: [], cycles: [], videos: [],
    students: [
      { id: "s1", coachId: "c1", name: "阿明", active: true, coachNote: "" },
      { id: "s2", coachId: "c1", name: "停課", active: false, coachNote: "" },
    ],
  } as unknown as Database;
}

interface Opts { exercise?: string; load: number; reps?: number; rpe: number; sets: number; rxSets?: number; isMain?: boolean; note?: string; done?: boolean }

/** 一堂課一個動作：每組同重量（同一個錨定重量擴容） */
function session(db: Database, date: string, o: Opts) {
  const ex = o.exercise ?? "低槓深蹲";
  const id = `day-${date}-${ex}`;
  if (!db.days.some((d) => d.id === id)) db.days.push({ id, studentId: "s1", date, title: "D1", weekNo: 1, studentNote: o.note, completedAt: o.done === false ? null : `${date}T03:00:00Z` } as never);
  const rxId = `rx-${id}`;
  db.prescriptions.push({ id: rxId, dayId: id, studentId: "s1", order: 1, exercise: ex, isMain: o.isMain ?? true, sets: o.rxSets ?? o.sets, reps: o.reps ?? 5, targetRpe: 7, loadMinKg: 0, loadMaxKg: 0, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
  for (let i = 0; i < o.sets; i += 1) {
    db.sets.push({ id: `set-${rxId}-${i}`, prescriptionId: rxId, studentId: "s1", setNo: i + 1, isWorking: true, loadKg: o.load, reps: o.reps ?? 5, rpe: o.rpe, note: "", at: `${date}T02:00:00Z` } as never);
  }
}

describe("每週統整", () => {
  it("只列在學學員，週一到週日，算到今天", () => {
    const d = buildWeeklyDigest(emptyDb(), SAT, new Date("2026-12-19T12:00:00Z"));
    expect(d).toMatchObject({ week: WEEK, end: "2026-12-20", asOf: SAT, generatedAt: "2026-12-19T12:00:00.000Z" });
    expect(d.students.map((s) => s.name)).toEqual(["阿明"]);
    expect(d.students[0].lifts).toEqual([]);
    expect(digestMarkdown(d)).toContain("近 6 週沒有主項紀錄");
  });

  it("容量：總噸位、三大項噸位、和上週與前 4 週平均比", () => {
    const db = emptyDb();
    // 前 4 週每週 130×5×5 = 3250；本週 130×5×6 = 3900，加一個輔助項 20×10×3 = 600
    for (let i = 4; i >= 1; i -= 1) session(db, addDays(WEEK, -7 * i), { load: 130, rpe: 7, sets: 5 });
    session(db, WEEK, { load: 130, rpe: 7, sets: 6 });
    session(db, WEEK, { exercise: "啞鈴划船", load: 20, reps: 10, rpe: 8, sets: 3, isMain: false });
    const s = buildWeeklyDigest(db, SAT).students[0];
    expect(s.volume.thisWeek).toEqual({ totalKg: 4500, mainKg: 3900, workingSets: 9, mainSets: 6 });
    expect(s.volume.lastWeek).toEqual({ totalKg: 3250, mainKg: 3250, workingSets: 5, mainSets: 5 });
    expect(s.volume.changePct).toBe(38.5);
    expect(s.volume.avg4Kg).toBe(3250);
    expect(s.volume.ratioToAvg4).toBe(1.38);
    expect(s.volumeHint).toContain("容量跳得多");
  });

  it("主項沿用推進曲線：同重量組數在長 → 擴容，重量不動", () => {
    const db = emptyDb();
    session(db, addDays(WEEK, -14), { load: 130, rpe: 7, sets: 5 });
    session(db, addDays(WEEK, -7), { load: 130, rpe: 7, sets: 6 });
    session(db, WEEK, { load: 130, rpe: 7, sets: 7, note: "膝蓋有點緊" });
    const s = buildWeeklyDigest(db, SAT).students[0];
    const sq = s.lifts.find((l) => l.lift === "squat")!;
    expect(sq.label).toBe("蹲舉");
    expect(sq.thisWeek).toMatchObject({ topKg: 130, workingSets: 7 });
    expect(sq.change).toEqual({ topKgPct: 0, avgKgPct: 0, sets: 1 });
    expect(sq.mode.kind).toBe("volume");
    expect(sq.nextWeek).toMatchObject({ loadKg: 130, ratePct: 0 });
    expect(s.notes).toEqual([{ date: WEEK, text: "膝蓋有點緊" }]);
    const text = digestMarkdown(buildWeeklyDigest(db, SAT));
    expect(text).toContain("## 阿明");
    expect(text).toContain("**蹲舉**");
    expect(text).toContain("下週：擴容");
    expect(text).toContain("重量不動");
  });

  it("還沒做的課、沒練的課、下週已排的主項", () => {
    const db = emptyDb();
    session(db, WEEK, { load: 100, rpe: 7, sets: 3 });
    session(db, addDays(WEEK, 2), { load: 100, rpe: 7, sets: 0, rxSets: 3, done: false });
    db.days.push({ id: "skip", studentId: "s1", date: addDays(WEEK, 3), title: "D3", weekNo: 1, skipped: true } as never);
    db.days.push({ id: "next", studentId: "s1", date: addDays(WEEK, 7), title: "D1", weekNo: 2 } as never);
    db.prescriptions.push({ id: "rx-next", dayId: "next", studentId: "s1", order: 1, exercise: "賽推", isMain: true, sets: 4, reps: 5, targetRpe: 7, loadMinKg: 100, loadMaxKg: 105, plannedKg: 0, volumeMode: "anchored", maxExtraSets: 0, note: "" } as never);
    const s = buildWeeklyDigest(db, SAT).students[0];
    expect(s.days).toEqual({ planned: 3, done: 1, skipped: 1, notYet: ["12/16 D1"] });
    expect(s.nextWeekPlanned).toEqual([{ lift: "臥推", sets: 4, kgRange: "100 至 105" }]);
  });

  it("檔名", () => {
    expect(DIGEST_FILES.weekMd(WEEK)).toBe("weekly-digest-2026-12-14.md");
    expect(DIGEST_FILES.latestMd).toBe("weekly-digest-latest.md");
  });

  it("最上面有整體疲勞和下週排課提醒", () => {
    const db = emptyDb();
    session(db, addDays(WEEK, -7), { load: 130, rpe: 7, sets: 5 });
    session(db, WEEK, { load: 130, rpe: 7, sets: 5 });
    const md = digestMarkdown(buildWeeklyDigest(db, SAT));
    expect(md).toContain("## 本週整體疲勞");
    expect(md).toContain("偏累 0 位、留意 0 位、正常 1 位、沒紀錄 0 位");
    expect(md).toContain("- 還沒排：阿明");
    expect(md.indexOf("## 下週排課提醒")).toBeLessThan(md.indexOf("## 阿明"));
  });
});
