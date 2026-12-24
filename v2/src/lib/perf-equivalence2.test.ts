import { describe, expect, it } from "vitest";
import { legacyDayStatus, legacyDayTiming, legacyRestStat, legacyStudentExecution } from "@/lib/__fixtures__/execution-legacy";
import { anchorWeeksOf as legacyAnchorWeeks, historyInsights as legacyHistoryInsights, liftBlocks as legacyLiftBlocks } from "@/lib/__fixtures__/history-insights-legacy";
import { buildCurveReport as legacyCurve } from "@/lib/__fixtures__/progression-curve-legacy";
import { dayIntensity as legacyDayIntensity, sameDayLastWeek as legacySameDay, weekResponse as legacyWeekResponse } from "@/lib/__fixtures__/week-response-legacy";
import { studentExecution } from "@/lib/execution";
import { anchorWeeksOf, historyInsights, liftBlocks } from "@/lib/history-insights";
import { buildCurveReport } from "@/lib/progression-curve";
import { dayStatus } from "@/lib/program";
import { dayTiming, restStat } from "@/lib/session-timing";
import { buildSetIndex } from "@/lib/set-index";
import { dayIntensity, intensityContext, sameDayLastWeek, weekResponse } from "@/lib/week-response";
import { addDays, weekStart } from "@/lib/dates";
import type { Database, Day, Prescription, SetLog } from "@/lib/types";

const TODAY = "2026-12-20";

function rngOf(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

const NAMES = ["深蹲", "臥推", "硬舉", "高槓深蹲", "SSB深蹲", "暫停低槓", "窄推", "賽推", "相撲", "RDL", "節奏臥推", "前蹲", "划船", "未知動作"];

/** 多位學員、含各種奇怪資料（重複 id、同時間、壞日期、孤兒組、歷史匯入、影片、調整）的隨機資料庫。 */
function randomDb(seed: number): Database {
  const rnd = rngOf(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const db: Database = {
    users: [], coaches: [{ id: "c1", name: "A" }], students: [], days: [], prescriptions: [], sets: [],
    adjustments: [], readiness: [], threads: [], cycles: [], videos: [], prs: [], pains: [], competitions: [], inboxDone: [],
  };
  const monday = weekStart(TODAY);
  const nStudents = 5;
  for (let i = 0; i < nStudents; i++) {
    const id = `s${i}`;
    db.students.push({ id, coachId: "c1", name: `學員${i}`, active: true, coachNote: "", ...(i === 1 ? { ratioOverrides: { "squat-high": 0.9, "bench-close": 0.88 } } : {}) } as never);
    if (i === 4) continue; // 空學員：沒有課、沒有組
    const hist = i === 2;
    const cycleStart = addDays(monday, -7 * 12);
    db.cycles.push({ id: hist ? `hist-cy${i}` : `cy${i}`, studentId: id, name: hist ? "歷史｜舊課表" : "週期", startWeek: cycleStart, weeks: 14, ...(i === 0 ? { progression: { stepRangePct: { squat: [0, 2.5], bench: [0, 2], deadlift: [0, 3] } } } : {}) } as never);
    for (let w = -11; w <= 1; w++) {
      const nDays = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < nDays; k++) {
        const date = addDays(monday, 7 * w + k * 2);
        const past = date < TODAY && rnd() > 0.1;
        const day: Day = { id: `${hist ? "hist-" : ""}d${i}-${w}-${k}`, studentId: id, date, title: rnd() > 0.7 ? "D2" : "上肢", weekNo: w + 12, isD2: false };
        if (past && rnd() > 0.5) day.completedAt = `${date}T10:00:00.000Z`;
        if (past && rnd() > 0.9) day.skipped = true;
        if (rnd() > 0.8) day.studentNote = "今天不錯";
        if (rnd() > 0.85) day.feeling = 3;
        db.days.push(day);
        const nRx = Math.floor(rnd() * 5); // 可能 0 個處方
        for (let o = 0; o < nRx; o++) {
          const exercise = o === 0 ? ["深蹲", "臥推", "硬舉"][k % 3] : pick(NAMES);
          const rx: Prescription = {
            id: `p${i}-${w}-${k}-${o}`, dayId: day.id, studentId: id, order: rnd() > 0.8 ? 0 : o, exercise,
            isMain: o < 2, sets: 2 + Math.floor(rnd() * 3), reps: 5, targetRpe: 7 + Math.floor(rnd() * 3), loadMinKg: 90, loadMaxKg: 100, plannedKg: 95, volumeMode: "anchored", maxExtraSets: 0, note: "",
            ...(rnd() > 0.7 ? { scheme: "topset" as const, backoffRpe: 7 } : {}),
            ...(rnd() > 0.85 ? { effort: pick(["rir", "mrs", "rpe"] as const) } : {}),
          };
          db.prescriptions.push(rx);
          if (!past && rnd() > 0.4) continue;
          const n = Math.floor(rnd() * 6);
          for (let m = 1; m <= n; m++) {
            const base = 80 + Math.floor(rnd() * 5) * 5 + w * 1.25;
            const mm = rnd() > 0.7 ? 10 : 10 + Math.floor(rnd() * 40); // 常有同一分鐘
            const set: SetLog = {
              id: `set${db.sets.length}`, prescriptionId: rx.id, studentId: id, setNo: m, isWorking: rnd() > 0.15, loadKg: rnd() > 0.97 ? 0 : base,
              reps: rnd() > 0.9 ? 12 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 5), rpe: 6 + Math.floor(rnd() * 9) / 2, note: "", at: `${date}T${m === 5 ? "11" : "10"}:${String(m * 3 + (mm % 3)).padStart(2, "0")}:${rnd() > 0.5 ? "00" : "30"}.000Z`,
              ...(rnd() > 0.9 ? { substitute: "別的" } : {}),
              ...(rnd() > 0.9 ? { isTest: true } : {}),
              ...(rnd() > 0.7 ? { rpeSource: rnd() > 0.5 ? ("default" as const) : ("picked" as const) } : {}),
              ...(rnd() > 0.95 ? { rir: 2, mrs: true, coachModifiedAt: `${date}T12:00:00.000Z` } : {}),
            };
            // 同時間但字串格式不同；壞日期
            if (rnd() > 0.93) set.at = set.at.replace(".000Z", "Z");
            if (rnd() > 0.985) set.at = "not-a-date";
            db.sets.push(set);
            if (rnd() > 0.99) db.sets.push({ ...set }); // 重複 id 的組
          }
        }
      }
    }
  }
  // 孤兒組、別人的組、處方 id 重複（不同天）
  db.sets.push({ id: "orphan", prescriptionId: "nope", studentId: "s0", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: `${addDays(TODAY, -8)}T10:00:00.000Z` });
  if (db.prescriptions.length > 20) db.prescriptions.push({ ...db.prescriptions[5], dayId: db.prescriptions[9].dayId });
  // 影片：ready / uploading / 沒綁處方 / topSet 有無
  for (let v = 0; v < 8; v++) {
    const rx = db.prescriptions[Math.floor(rnd() * db.prescriptions.length)];
    db.videos.push({ id: `v${v}`, studentId: rx.studentId, prescriptionId: v === 7 ? null : rx.id, exercise: rx.exercise, date: TODAY, mime: "video/mp4", size: 1, note: "", uploadedBy: v % 2 ? "coach" : "student", createdAt: `${TODAY}T0${v}:00:00.000Z`, status: v % 3 === 0 ? "uploading" : "ready", driveFileId: null, ...(v % 2 ? { topSet: v % 4 === 1 } : {}), ...(v === 2 ? { setNo: 2 } : {}) } as never);
  }
  // 調整
  for (let a = 0; a < 8; a++) {
    const rx = db.prescriptions[Math.floor(rnd() * db.prescriptions.length)];
    db.adjustments.push({ id: `a${a}`, studentId: rx.studentId, dayId: rx.dayId, prescriptionId: rx.id, draft: {} as never, status: pick(["open", "accepted", "rejected"] as const), createdAt: `${TODAY}T00:00:00.000Z`, coachReply: rnd() > 0.5 ? "好" : "" });
  }
  for (let r = 0; r < 20; r++) db.readiness.push({ id: `r${r}`, studentId: "s0", date: addDays(TODAY, -r * 3), sleepHours: 5 + rnd() * 3, hrv: 40 + rnd() * 30, restingHr: 55 + rnd() * 5, gripKg: null, steps: null, bodyweightKg: null, soreness: 1 + Math.floor(rnd() * 5), stress: 2, mood: 3 });
  if (seed % 3 === 0) db.exerciseLibrary = [
    { id: "squat-low", name: "低槓深蹲", lift: "squat", kind: "competition", ratio: 1, track: true, aliases: ["低槓"] },
    { id: "squat-high", name: "高槓深蹲", lift: "squat", kind: "variant", ratio: 0.94, track: true },
    { id: "bench-comp", name: "賽推", lift: "bench", kind: "competition", ratio: 1, track: true, aliases: ["臥推"] },
  ] as never;
  return db;
}

const same = (got: unknown, want: unknown) => {
  expect(got).toEqual(want);
  expect(JSON.stringify(got)).toBe(JSON.stringify(want));
};

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

describe("studentExecution／dayStatus／dayTiming／restStat：索引版和舊的全表掃描版完全相同", () => {
  it("多組隨機資料逐學員、逐天、逐處方一致（含重複 id、同時間、壞日期、影片、調整、空學員）", () => {
    let items = 0, withVideos = 0, withTiming = 0, withRest = 0, doneDays = 0;
    for (const seed of SEEDS) {
      const db = randomDb(seed);
      const idx = buildSetIndex(db);
      for (const s of db.students) {
        const got = studentExecution(db, s.id);
        same(got, legacyStudentExecution(db, s.id));
        for (const d of got) { for (const it of d.items) { items++; if (it.videos.length) withVideos++; if (it.rest) withRest++; } if (d.timing) withTiming++; if (d.status === "done") doneDays++; }
      }
      for (const day of db.days) {
        same(dayStatus(db, day, idx), legacyDayStatus(db, day));
        same(dayStatus(db, day), legacyDayStatus(db, day));
        same(dayTiming(db, day.id, idx), legacyDayTiming(db, day.id));
      }
      for (const p of db.prescriptions) same(restStat(db, p.id, p.isMain, idx), legacyRestStat(db, p.id, p.isMain));
      same(studentExecution(db, "nobody"), []);
    }
    expect(items).toBeGreaterThan(500);
    expect(withVideos).toBeGreaterThan(0);
    expect(withTiming).toBeGreaterThan(50);
    expect(withRest).toBeGreaterThan(50);
    expect(doneDays).toBeGreaterThan(20);
  }, 120_000);

  it("同時間的組挑到同一組（dayTiming 起點依資料庫順序）", () => {
    const db = randomDb(99);
    const day = db.days.find((d) => d.studentId === "s0")!;
    const rxs = db.prescriptions.filter((p) => p.dayId === day.id);
    const [a, b] = rxs.length >= 2 ? rxs : [rxs[0], rxs[0]];
    // 兩個處方各一組、同一個瞬間、字串格式不同；b 的組在資料庫裡比較前面
    db.sets.unshift({ id: "x1", prescriptionId: b.id, studentId: "s0", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: `${day.date}T05:00:00Z` });
    db.sets.push({ id: "x2", prescriptionId: a.id, studentId: "s0", setNo: 1, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: `${day.date}T05:00:00.000Z` }, { id: "x3", prescriptionId: a.id, studentId: "s0", setNo: 2, isWorking: true, loadKg: 100, reps: 5, rpe: 8, note: "", at: `${day.date}T05:09:00.000Z` });
    same(dayTiming(db, day.id, buildSetIndex(db)), legacyDayTiming(db, day.id));
    same(studentExecution(db, "s0"), legacyStudentExecution(db, "s0"));
  });

  it("不修改資料（凍結的唯讀資料也能跑，索引不外洩）", () => {
    const db = randomDb(5);
    const before = JSON.stringify(db);
    const frozen = (function freeze<T>(o: T): T { if (o && typeof o === "object") { Object.values(o).forEach(freeze); Object.freeze(o); } return o; })(structuredClone(db));
    same(studentExecution(frozen, "s0"), legacyStudentExecution(db, "s0"));
    same(buildCurveReport(frozen, "s0", addDays(weekStart(TODAY), 7)), legacyCurve(db, "s0", addDays(weekStart(TODAY), 7)));
    expect(JSON.stringify(db)).toBe(before);
  });
});

describe("buildCurveReport／weekResponse／historyInsights：共用 rowsOf＋動作庫快取版和舊版輸出相同", () => {
  it("多組隨機資料、多個排課週、每位學員一致", () => {
    let withLifts = 0, withMode = 0, withSuggestion = 0;
    const kinds = new Set<string>();
    for (const seed of SEEDS.slice(0, 12)) {
      const db = randomDb(seed);
      for (const s of db.students) {
        for (const off of [-3, -1, 0, 1, 2]) {
          const planWeek = addDays(weekStart(TODAY), 7 * off);
          const got = buildCurveReport(db, s.id, planWeek);
          same(got, legacyCurve(db, s.id, planWeek));
          if (got.lifts.length) withLifts++;
          for (const l of got.lifts) { kinds.add(l.mode.kind); kinds.add(l.status); if (l.suggestion) withSuggestion++; if (l.profile.basedOn === "history") withMode++; }
          const ref = addDays(planWeek, -7);
          same(weekResponse(db, s.id, ref, TODAY), legacyWeekResponse(db, s.id, ref, TODAY));
        }
        same(historyInsights(db, s.id), legacyHistoryInsights(db, s.id));
        for (const lift of ["squat", "bench", "deadlift"] as const) {
          same(liftBlocks(db, s.id, lift), legacyLiftBlocks(db, s.id, lift));
          same(anchorWeeksOf(db, s.id, lift), legacyAnchorWeeks(db, s.id, lift));
          same(anchorWeeksOf(db, s.id, lift, addDays(TODAY, -20)), legacyAnchorWeeks(db, s.id, lift, addDays(TODAY, -20)));
        }
      }
    }
    expect(withLifts).toBeGreaterThan(100);
    expect(withSuggestion).toBeGreaterThan(50);
    expect(withMode).toBeGreaterThan(0);
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  }, 300_000);
});

describe("dayIntensity／sameDayLastWeek：共用 context 版和舊版輸出相同", () => {
  it("每天（含共用同一個 context）、每個週一致", () => {
    let nonEmpty = 0;
    for (const seed of SEEDS.slice(0, 12)) {
      const db = randomDb(seed);
      for (const s of db.students) {
        const ctx = intensityContext(db, s.id);
        for (const d of db.days.filter((x) => x.studentId === s.id)) {
          const want = [...legacyDayIntensity(db, s.id, d.id)];
          same([...dayIntensity(db, s.id, d.id)], want);
          same([...dayIntensity(db, s.id, d.id, ctx)], want);
          if (want.length) nonEmpty++;
        }
        for (let off = -10; off <= 1; off++) {
          const week = addDays(weekStart(TODAY), 7 * off);
          same(sameDayLastWeek(db, s.id, week), legacySameDay(db, s.id, week));
        }
      }
    }
    expect(nonEmpty).toBeGreaterThan(300);
  }, 120_000);
});
