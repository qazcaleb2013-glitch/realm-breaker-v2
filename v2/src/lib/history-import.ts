import { addDays, weekStart } from "@/lib/dates";
import { MAX_CYCLE_WEEKS } from "@/lib/cycles";
import type { Cycle, Database, Day, Prescription, Readiness, SetLog, Student } from "@/lib/types";

/**
 * 舊學員課表（Google 試算表整理出來、凍結在 data/history/*.json）匯入成歷史紀錄。
 *
 * - 原表幾乎沒有日期：最後一週排在「這位學員第一筆網站課表的前一週」（沒有課表就是本週的前一週），往回每週 7 天，週內平均排開。
 * - 每個分頁是一個「歷史｜分頁名」週期，方便在週期圖上分段看。
 * - 只新增，不動學員原本的課表、紀錄、週期與狀態。匯入的資料 id 都是 hist-<key>-…，重新匯入或移除只動這些。
 * - 身體紀錄（有真實日期）匯成每日狀態；那天學員已經有狀態就不蓋。
 */

export interface HistorySet { loadKg: number | null; reps: number | null; rpe: number | null }
export interface HistoryExercise {
  exercise: string; scheme: string; notes: string[]; sets: HistorySet[];
  /** 教練寫的目標 RPE（舊表的 RPE 欄）。學員回報的 RPE 在每組的 rpe。 */
  targetRpe?: number | null;
}
export interface HistorySession { weekIndex: number; weekLabel: string; dayLabel: string; exercises: HistoryExercise[] }
export interface HistoryTab { tab: string; phase: string | null; sessions: HistorySession[] }
export interface HistoryBody {
  date: string; bodyweightKg: number | null; waistCm: number | null; sleepHours: number | null;
  restingHrBpm: number | null; hrvMs: number | null; steps: number | null;
}
export interface HistoryFile {
  key: string;
  /** 試算表上的學員名字 */
  name: string;
  source: { spreadsheet: string; spreadsheetId: string; exportedAt: string };
  datesApproximate: boolean;
  tabs: HistoryTab[];
  body: HistoryBody[];
}

export const HISTORY_NOTE = "舊課表匯入（日期依分頁順序推估）";

export const histPrefix = (key: string) => `hist-${key}-`;
const isHist = (id: string, key: string) => id.startsWith(histPrefix(key));

/** 一個分頁的同一個 weekIndex 裡，如果課表循環（第一堂的前三個動作又出現），依循環長度切成多週。回傳每堂課的全域週序。 */
export function assignWeeks(file: HistoryFile): { tab: HistoryTab; session: HistorySession; week: number }[] {
  const out: { tab: HistoryTab; session: HistorySession; week: number }[] = [];
  let week = -1;
  const sig = (s: HistorySession) => s.exercises.slice(0, 3).map((e) => e.exercise).join("|");
  for (const tab of file.tabs) {
    let i = 0;
    while (i < tab.sessions.length) {
      let j = i;
      while (j < tab.sessions.length && tab.sessions[j].weekIndex === tab.sessions[i].weekIndex) j += 1;
      const group = tab.sessions.slice(i, j);
      let cycle = group.findIndex((s, k) => k > 0 && sig(s) === sig(group[0]));
      if (cycle <= 0) cycle = group.length;
      group.forEach((session, k) => {
        if (k % cycle === 0) week += 1;
        out.push({ tab, session, week });
      });
      i = j;
    }
  }
  return out;
}

export interface HistoryBuild {
  days: Day[];
  prescriptions: Prescription[];
  sets: SetLog[];
  cycles: Cycle[];
  readiness: Readiness[];
  firstDate: string;
  lastDate: string;
  weeks: number;
}

/** 把一份歷史檔轉成網站的資料。endWeek = 最後一週的週一。 */
export function buildHistory(file: HistoryFile, studentId: string, endWeek: string): HistoryBuild {
  const p = histPrefix(file.key);
  const rows = assignWeeks(file);
  const totalWeeks = (rows.at(-1)?.week ?? -1) + 1;
  const perWeek = new Map<number, number>();
  rows.forEach((r) => perWeek.set(r.week, (perWeek.get(r.week) ?? 0) + 1));
  const seen = new Map<number, number>();
  const tabWeeks = new Map<string, { first: number; last: number }>();
  const days: Day[] = [], prescriptions: Prescription[] = [], sets: SetLog[] = [];

  rows.forEach(({ tab, session, week }, idx) => {
    const k = seen.get(week) ?? 0;
    seen.set(week, k + 1);
    const n = perWeek.get(week) ?? 1;
    const monday = addDays(endWeek, -(totalWeeks - 1 - week) * 7);
    const date = addDays(monday, Math.min(6, Math.floor((k * 7) / n)));
    const tw = tabWeeks.get(tab.tab) ?? { first: week, last: week };
    tw.last = week;
    tabWeeks.set(tab.tab, tw);
    const dayId = `${p}day-${String(idx + 1).padStart(4, "0")}`;
    const at = `${date}T04:00:00.000Z`; // 台北中午
    const label = session.dayLabel || `第 ${k + 1} 堂`;
    days.push({
      id: dayId, studentId, date, title: `${tab.tab}・${label}`.slice(0, 60), weekNo: week - tw.first + 1, isD2: false,
      completedAt: at, studentNote: HISTORY_NOTE,
    });
    session.exercises.forEach((ex, order) => {
      const rxId = `${p}rx-${String(idx + 1).padStart(4, "0")}-${order + 1}`;
      const loads = ex.sets.map((s) => s.loadKg).filter((v): v is number => v !== null && v > 0);
      const rpes = ex.sets.map((s) => s.rpe).filter((v): v is number => v !== null && v > 0);
      const mrs = ex.scheme === "3mrs";
      const isMain = loads.length > 0 && !mrs;
      const lo = loads.length ? Math.min(...loads) : 0, hi = loads.length ? Math.max(...loads) : 0;
      const target = ex.targetRpe ?? (rpes.length ? Math.max(...rpes) : 0);
      prescriptions.push({
        id: rxId, dayId, studentId, order: order + 1, exercise: ex.exercise.slice(0, 60), isMain,
        sets: ex.sets.length, reps: ex.sets.find((s) => s.reps)?.reps ?? 0,
        targetRpe: mrs ? 10 : target, effort: mrs ? "mrs" : "rpe",
        loadMinKg: lo, loadMaxKg: hi, plannedKg: hi,
        volumeMode: isMain ? "anchored" : "capacity", maxExtraSets: 0, scheme: "straight",
        note: ["舊課表", ...ex.notes].join("；").slice(0, 200),
      });
      ex.sets.forEach((s, i) => {
        const missing = [s.loadKg === null && isMain ? "未記重量" : "", s.rpe === null && !mrs ? "RPE 未記錄" : ""].filter(Boolean).join("；");
        sets.push({
          id: `${rxId}-s${i + 1}`, prescriptionId: rxId, studentId, setNo: i + 1, isWorking: true,
          loadKg: s.loadKg ?? 0, reps: s.reps ?? 0, rpe: s.rpe ?? 0, rpeSource: s.rpe ? "picked" : "default",
          mrs: mrs ? null : undefined, note: missing, at,
        });
      });
    });
  });

  const cycles: Cycle[] = [];
  for (const [tab, w] of tabWeeks) {
    let start = w.first;
    while (start <= w.last) {
      const weeks = Math.min(MAX_CYCLE_WEEKS, w.last - start + 1);
      cycles.push({
        id: `${p}cycle-${cycles.length + 1}`, studentId, name: `歷史｜${tab}`.slice(0, 40),
        startWeek: addDays(endWeek, -(totalWeeks - 1 - start) * 7), weeks,
      });
      start += weeks;
    }
  }

  const readiness: Readiness[] = file.body.map((b, i) => ({
    id: `${p}rd-${i + 1}`, studentId, date: b.date, sleepHours: b.sleepHours, hrv: b.hrvMs, restingHr: b.restingHrBpm,
    gripKg: null, steps: b.steps, bodyweightKg: b.bodyweightKg, waistCm: b.waistCm, soreness: null, stress: null, mood: null,
  }));

  const dates = days.map((d) => d.date).sort();
  return { days, prescriptions, sets, cycles, readiness, firstDate: dates[0] ?? endWeek, lastDate: dates.at(-1) ?? endWeek, weeks: totalWeeks };
}

/** 歷史放在哪一週結束：這位學員第一筆不是歷史的課表的前一週；沒有就是今天那週的前一週。 */
export function historyEndWeek(db: Database, studentId: string, key: string, today: string): string {
  const first = db.days.filter((d) => d.studentId === studentId && !isHist(d.id, key)).map((d) => d.date).sort()[0];
  return addDays(weekStart(first ?? today), -7);
}

/** 移除這份歷史匯入過的資料（只動 hist-<key>- 開頭的）。回傳刪掉幾堂課。 */
export function removeHistory(db: Database, key: string): number {
  const before = db.days.length;
  const keep = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !isHist(x.id, key));
  db.days = keep(db.days);
  db.prescriptions = keep(db.prescriptions);
  db.sets = keep(db.sets);
  db.cycles = keep(db.cycles);
  db.readiness = keep(db.readiness);
  db.students = db.students.filter((s) => s.id !== `${histPrefix(key)}student` || db.days.some((d) => d.studentId === s.id));
  return before - db.days.length;
}

/** 這份歷史目前接在哪位學員身上（沒匯入過是 null）。 */
export function importedTo(db: Database, key: string): string | null {
  return db.days.find((d) => isHist(d.id, key))?.studentId ?? null;
}

/**
 * 匯入（或重新匯入）。target = 既有學員 id，或 "new" 新增一位只有歷史、沒有登入帳號的學員。
 * 先清掉這份歷史之前匯入的資料，再整批放進去。
 */
export function applyHistory(db: Database, file: HistoryFile, coachId: string, target: string, today: string):
  { studentId: string; studentName: string; created: boolean; build: HistoryBuild } | { error: string } {
  let student: Student | undefined;
  let created = false;
  if (target === "new") {
    const id = `${histPrefix(file.key)}student`;
    student = db.students.find((s) => s.id === id);
    if (!student) {
      student = { id, coachId, name: file.name, active: true, coachNote: "" };
      db.students.push(student);
      created = true;
    }
  } else {
    student = db.students.find((s) => s.id === target && s.coachId === coachId);
    if (!student) return { error: "找不到這位學員" };
  }
  removeHistory(db, file.key);
  if (!db.students.includes(student)) db.students.push(student); // removeHistory 可能把剛建的歷史學員拿掉
  const build = buildHistory(file, student.id, historyEndWeek(db, student.id, file.key, today));
  const hasReadiness = new Set(db.readiness.filter((r) => r.studentId === student.id).map((r) => r.date));
  db.days.push(...build.days);
  db.prescriptions.push(...build.prescriptions);
  db.sets.push(...build.sets);
  db.cycles.push(...build.cycles);
  db.readiness.push(...build.readiness.filter((r) => !hasReadiness.has(r.date)));
  return { studentId: student.id, studentName: student.name, created, build };
}
