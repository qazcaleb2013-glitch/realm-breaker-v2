/**
 * 試算表課表 ↔ 網站資料庫。純函式（不呼叫 Google），方便測試。
 *
 * 讀：applySheetProgram 把解析好的課表放進資料庫——
 *   - 今天的課：今天已經開始記錄的那堂；否則是試算表裡第一個還沒填實際重量的課。
 *   - 已完成的課：匯入成歷史（若網站上已有紀錄，以網站為準）。
 * 寫：sheetWritesFor 依網站上的組紀錄，產生要寫回試算表的儲存格（實際重量、末組重量、末組 RPE）。
 */
import { addDays } from "@/lib/date-utils";
import type { Database, Prescription, SetLog, TrainingDay } from "@/lib/domain";
import { columnLetter, quoteTab, type CellWrite } from "@/lib/google-sheets";
import { nextSession, type RbExercise, type RbProgram, type RbSession } from "@/lib/imports/rb-program-parser";
import { todayInTaipei } from "@/lib/labels";

const IMPORTED_SET_PREFIX = "set-sheet-";

export const sessionKey = (s: Pick<RbSession, "weekNo" | "dayNo">) => `w${s.weekNo}d${s.dayNo}`;
const dayIdFor = (studentId: string, key: string) => `day-sheet-${studentId}-${key}`;
const rxIdFor = (studentId: string, key: string, index: number) => `rx-sheet-${studentId}-${key}-${index + 1}`;

const round25 = (v: number) => Math.round(v / 2.5) * 2.5;

function targetRpeFor(ex: RbExercise): number {
  if (ex.target.kind === "rpe") return ex.target.rpe;
  if (ex.target.kind === "repeatTop") return 5;
  return ex.lastTargetRpe ?? 7;
}

function cueFor(ex: RbExercise): string {
  const parts: string[] = [];
  if (ex.target.kind === "pct") parts.push(`頂組 ×${ex.target.pct}`);
  if (ex.target.kind === "repeatTop") parts.push("同重量重複頂組");
  if (ex.reps === null && ex.repsText) parts.push(`每組 ${ex.repsText}`);
  if (ex.note) parts.push(ex.note);
  return parts.join("；").slice(0, 200);
}

export function prescriptionFromSheet(
  ex: RbExercise,
  index: number,
  ids: { studentId: string; dayId: string; key: string },
): Prescription {
  const hasLoad = ex.loadMinKg !== null && ex.loadMaxKg !== null;
  const min = ex.loadMinKg ?? 0;
  const max = ex.loadMaxKg ?? 0;
  const planned = hasLoad ? Math.min(max, Math.max(min, round25((min + max) / 2))) : 0;
  const extra = Math.min(3, Math.max(0, ex.setsMax - ex.setsMin));
  return {
    id: rxIdFor(ids.studentId, ids.key, index),
    dayId: ids.dayId,
    studentId: ids.studentId,
    exercise: ex.name,
    cue: cueFor(ex),
    order: index + 1,
    // 有建議重量區間的才是槓鈴主項（顯示槓片、主項不限時休息）
    isMainLift: hasLoad,
    defaultSets: Math.max(1, ex.setsMin),
    reps: ex.reps ?? 1,
    loadRangeMinKg: min,
    loadRangeMaxKg: max,
    maxExtraSets: extra,
    volumeMode: extra > 0 ? "capacity" : "anchored",
    scheme: "standard",
    targetRpe: targetRpeFor(ex),
    plannedLoadKg: planned,
    previousLoadKg: null,
    sheet: { ...ex.cells },
  };
}

function taipeiDate(iso: string): string {
  return todayInTaipei(new Date(iso));
}

const isImported = (set: SetLog) => set.id.startsWith(IMPORTED_SET_PREFIX);

export interface ApplyResult {
  todayKey: string | null;
  history: number;
}

export function applySheetProgram(
  db: Database,
  studentId: string,
  program: RbProgram,
  tab: string,
  today = todayInTaipei(),
): ApplyResult {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) throw new Error("找不到學員");
  const coachId = student.coachId;

  const ownSheetDays = db.days.filter((d) => d.studentId === studentId && d.sheetKey);
  const ownSheetRx = new Set(db.prescriptions.filter((p) => ownSheetDays.some((d) => d.id === p.dayId)).map((p) => p.id));
  const appSets = db.setLogs.filter((s) => ownSheetRx.has(s.prescriptionId) && !isImported(s));

  // 今天已經開始的那堂優先，避免記到一半（寫回後試算表顯示已完成）就跳到下一堂
  const startedToday = ownSheetDays.find((d) =>
    appSets.some(
      (s) => taipeiDate(s.completedAt) === today && db.prescriptions.find((p) => p.id === s.prescriptionId)?.dayId === d.id,
    ),
  );
  const todaySession =
    (startedToday && program.sessions.find((s) => sessionKey(s) === startedToday.sheetKey)) || nextSession(program);
  const todayKey = todaySession ? sessionKey(todaySession) : null;

  // 清掉這個學員舊的試算表課（網站上記的組保留，處方 id 固定，重建後會接回去）
  const oldDayIds = new Set(ownSheetDays.map((d) => d.id));
  db.days = db.days.filter((d) => !oldDayIds.has(d.id));
  db.prescriptions = db.prescriptions.filter((p) => !oldDayIds.has(p.dayId));
  db.setLogs = db.setLogs.filter((s) => !(ownSheetRx.has(s.prescriptionId) && isImported(s)));
  const appSetRx = new Set(appSets.map((s) => s.prescriptionId));

  const makeDay = (session: RbSession, date: string): TrainingDay => ({
    id: dayIdFor(studentId, sessionKey(session)),
    studentId,
    coachId,
    date,
    blockName: `${tab} · ${session.title}`.slice(0, 80),
    phase: "base_strength",
    weekNo: session.weekNo,
    dayNo: session.dayNo,
    isD2Day: false,
    earlyStopAcceptedIds: [],
    sheetKey: sessionKey(session),
  });

  // 歷史：已完成的課，由近到遠推估日期（一週約 5 堂）
  const done = program.sessions.filter((s) => s.done && sessionKey(s) !== todayKey);
  const historyDays: TrainingDay[] = [];
  const newRx: Prescription[] = [];
  const newSets: SetLog[] = [];
  done
    .slice()
    .reverse()
    .forEach((session, back) => {
      const key = sessionKey(session);
      const dayId = dayIdFor(studentId, key);
      const loggedDate = appSets
        .filter((s) => s.prescriptionId.startsWith(`rx-sheet-${studentId}-${key}-`))
        .map((s) => taipeiDate(s.completedAt))
        .sort()
        .at(-1);
      const date = loggedDate ?? addDays(today, -Math.round(((back + 1) * 7) / 5));
      historyDays.push(makeDay(session, date));
      session.exercises.forEach((ex, i) => {
        const rx = prescriptionFromSheet(ex, i, { studentId, dayId, key });
        newRx.push(rx);
        if (appSetRx.has(rx.id)) return; // 網站上有紀錄就不重複匯入
        ex.actualSets.forEach((set, n) => {
          newSets.push({
            id: `${IMPORTED_SET_PREFIX}${rx.id}-${n + 1}`,
            prescriptionId: rx.id,
            studentId,
            setNo: n + 1,
            isWorkingSet: true,
            loadKg: set.loadKg ?? 0,
            reps: ex.reps ?? 0,
            rpe: set.rpe ?? 0,
            qualityOk: null,
            note: n === 0 ? `試算表：${ex.actualText}`.slice(0, 300) : "",
            completedAt: `${date}T10:${String(Math.min(59, i * 6 + n)).padStart(2, "0")}:00.000Z`,
          });
        });
      });
    });

  const todayDays: TrainingDay[] = [];
  if (todaySession) {
    const day = makeDay(todaySession, today);
    todayDays.push(day);
    todaySession.exercises.forEach((ex, i) =>
      newRx.push(prescriptionFromSheet(ex, i, { studentId, dayId: day.id, key: sessionKey(todaySession) })),
    );
  }

  // 今天的課要排在這個學員所有課的最前面（buildStudentToday 取第一個）
  db.days = [...todayDays, ...historyDays, ...db.days];
  db.prescriptions.push(...newRx);
  db.setLogs.push(...newSets);
  return { todayKey, history: historyDays.length };
}

/** 組紀錄 → 試算表「實際重量」寫法，例如「165*3 @8/8.5/9」或「105/110 @6/6.5」。 */
export function formatActual(sets: Pick<SetLog, "loadKg" | "rpe">[]): string {
  if (sets.length === 0) return "";
  const fmt = (v: number) => String(Math.round(v * 100) / 100);
  const loads = sets.map((s) => s.loadKg);
  const sameLoad = loads.every((l) => l === loads[0]);
  const loadText = sameLoad
    ? `${fmt(loads[0])}${sets.length > 1 ? `*${sets.length}` : ""}`
    : loads.map(fmt).join("/");
  const rpes = sets.map((s) => s.rpe);
  const rpeText = rpes.every((r) => r === rpes[0]) ? fmt(rpes[0]) : rpes.map(fmt).join("/");
  return `${loadText} @${rpeText}`;
}

/** 依網站上這個處方的正式組，產生要寫回試算表的儲存格。沒有連結試算表的處方回傳空陣列。 */
export function sheetWritesFor(db: Database, prescriptionId: string, tab: string): CellWrite[] {
  const rx = db.prescriptions.find((p) => p.id === prescriptionId);
  if (!rx?.sheet) return [];
  const sets = db.setLogs
    .filter((s) => s.prescriptionId === prescriptionId && !isImported(s) && s.isWorkingSet)
    .sort((a, b) => a.setNo - b.setNo);
  const last = sets.at(-1);
  const at = (col: number) => `${quoteTab(tab)}!${columnLetter(col)}${rx.sheet!.row}`;
  const writes: CellWrite[] = [];
  if (rx.sheet.actualCol >= 0) writes.push({ range: at(rx.sheet.actualCol), value: formatActual(sets) });
  if (rx.sheet.lastLoadCol >= 0) writes.push({ range: at(rx.sheet.lastLoadCol), value: last ? last.loadKg : "" });
  if (rx.sheet.lastRpeCol >= 0) writes.push({ range: at(rx.sheet.lastRpeCol), value: last ? last.rpe : "" });
  return writes;
}
