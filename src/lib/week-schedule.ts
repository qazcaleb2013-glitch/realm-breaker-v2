/**
 * 把「本週」解析結果寫進這位學員的本週課表。
 * 只替換這位學員、由試算表來的、落在目標週或同一組 id 的 TrainingDay 與處方。
 * 不刪其他學員、不刪準備度、不刪與這些課無關的組數紀錄。
 */
import { addDays } from "@/lib/date-utils";
import type { Database, Phase, Prescription, SetLog, TrainingDay } from "@/lib/domain";
import { explicitCategory } from "@/lib/exercise-category";
import type { WeekExercise, WeekSession } from "@/lib/imports/week-tab-parser";

const IMPORTED_SET_PREFIX = "set-sheet-";

export function sheetSessionKey(weekNo: number, dayNo: number): string {
  return `w${weekNo}d${dayNo}`;
}

export function sheetDayId(studentId: string, weekNo: number, dayNo: number): string {
  return `day-sheet-${studentId}-${sheetSessionKey(weekNo, dayNo)}`;
}

const round25 = (value: number) => Math.round(value / 2.5) * 2.5;

export function dateForProgramDay(weekStart: string, dayNo: number): { date: string; note?: string } {
  const day = dayNo >= 1 ? dayNo : 1;
  const date = addDays(weekStart, day - 1);
  if (dayNo > 7) return { date, note: `第 ${dayNo} 天超過週日，日期排到 ${date}。` };
  return { date };
}

function prescriptionFor(ex: WeekExercise, index: number, ids: { studentId: string; dayId: string; key: string }): Prescription {
  const hasLoad = ex.loadMinKg != null && ex.loadMaxKg != null && ex.loadMaxKg > 0;
  const min = ex.loadMinKg ?? 0;
  const max = ex.loadMaxKg ?? 0;
  const planned = hasLoad ? Math.min(max, Math.max(min, round25((min + max) / 2))) : 0;
  const extra = ex.scheme === "3mrs" ? 0 : Math.min(3, Math.max(0, ex.setsMax - ex.setsMin));
  const category = explicitCategory(`${ex.name} ${ex.cue}`);
  return {
    id: `rx-sheet-${ids.studentId}-${ids.key}-${index + 1}`,
    dayId: ids.dayId,
    studentId: ids.studentId,
    exercise: ex.name,
    cue: ex.cue,
    order: index + 1,
    isMainLift: hasLoad,
    ...(ex.tier ? { tier: ex.tier } : {}),
    defaultSets: Math.max(1, ex.setsMin),
    reps: ex.reps ?? 1,
    loadRangeMinKg: min,
    loadRangeMaxKg: max,
    maxExtraSets: extra,
    volumeMode: extra > 0 ? "capacity" : "anchored",
    scheme: ex.scheme,
    targetRpe: ex.targetRpe ?? 7,
    plannedLoadKg: planned,
    previousLoadKg: ex.previousLoadKg,
    previousRpe: ex.previousRpe,
    previousFromSheet: ex.previousLoadKg != null || ex.previousRpe != null,
    ...(category ? { category } : {}),
    ...(ex.cells ? { sheet: { ...ex.cells } } : {}),
  };
}

export interface ApplyWeekResult {
  imported: number;
  todayKey: string | null;
  weekNo: number | null;
  weekStart: string;
  notes: string[];
}

function pickTodayKey(days: { key: string; date: string }[], today: string): string | null {
  if (!days.length) return null;
  const exact = days.find((day) => day.date === today);
  if (exact) return exact.key;
  const upcoming = [...days].filter((day) => day.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (upcoming) return upcoming.key;
  return [...days].sort((a, b) => b.date.localeCompare(a.date))[0]?.key ?? null;
}

/**
 * 寫入本週課表。`weekStart` 是第 1 天的日期（預設為台北本週一）。
 * 同一組 `day-sheet-<studentId>-wNdN` 再匯入會蓋掉舊處方，學員在網站上記的組數留著。
 */
export function applyWeekSchedule(
  db: Database,
  studentId: string,
  sessions: WeekSession[],
  options: {
    weekStart: string;
    today: string;
    notes?: string[];
    phase?: Phase;
    /**
     * 每一堂的識別碼。預設是試算表的 wNdN（同一份「本週」換起始日會搬過去）。
     * 網站課表頁傳入跟日期綁定的識別碼，避免不同週的「第 1 週第 1 天」互相覆蓋。
     */
    keyFor?: (session: WeekSession) => string;
  },
): ApplyWeekResult {
  const keyOf = options.keyFor ?? ((session: WeekSession) => sheetSessionKey(session.weekNo, session.dayNo));
  const dayIdOf = (session: WeekSession) => `day-sheet-${studentId}-${keyOf(session)}`;
  const student = db.students.find((item) => item.id === studentId);
  if (!student) throw new Error("找不到學員");
  const notes = [...(options.notes ?? [])];
  const weekStart = options.weekStart;
  const weekEnd = addDays(weekStart, 6);
  const importedIds = new Set(sessions.map(dayIdOf));

  const replaced = db.days.filter((day) => {
    if (day.studentId !== studentId || !day.sheetKey) return false;
    if (importedIds.has(day.id)) return true;
    return day.date >= weekStart && day.date <= weekEnd;
  });
  const replacedDayIds = new Set(replaced.map((day) => day.id));
  const oldRxIds = new Set(db.prescriptions.filter((item) => replacedDayIds.has(item.dayId)).map((item) => item.id));
  const appLogged = new Set(
    db.setLogs
      .filter((set) => oldRxIds.has(set.prescriptionId) && !set.id.startsWith(IMPORTED_SET_PREFIX))
      .map((set) => set.prescriptionId),
  );

  db.setLogs = db.setLogs.filter((set) => !(oldRxIds.has(set.prescriptionId) && set.id.startsWith(IMPORTED_SET_PREFIX)));
  db.days = db.days.filter((day) => !replacedDayIds.has(day.id));
  db.prescriptions = db.prescriptions.filter((item) => !replacedDayIds.has(item.dayId));

  const dated: { session: WeekSession; date: string; key: string; dayId: string }[] = [];
  for (const session of sessions) {
    const placed = dateForProgramDay(weekStart, session.dayNo);
    if (placed.note) notes.push(placed.note);
    dated.push({
      session,
      date: placed.date,
      key: keyOf(session),
      dayId: dayIdOf(session),
    });
  }

  const newDays: TrainingDay[] = [];
  const newRx: Prescription[] = [];
  const newSets: SetLog[] = [];
  for (const item of dated) {
    const previous = replaced.find((day) => day.id === item.dayId);
    const title = item.session.title ? ` ${item.session.title}` : "";
    newDays.push({
      id: item.dayId,
      studentId,
      coachId: student.coachId,
      date: item.date,
      blockName: `本週 · 第${item.session.weekNo}週 第${item.session.dayNo}天${title}`.slice(0, 80),
      phase: options.phase ?? "base_strength",
      weekNo: item.session.weekNo,
      dayNo: item.session.dayNo,
      isD2Day: false,
      earlyStopAcceptedIds: previous?.earlyStopAcceptedIds ?? [],
      sheetKey: item.key,
    });
    item.session.exercises.forEach((exercise, index) => {
      const rx = prescriptionFor(exercise, index, { studentId, dayId: item.dayId, key: item.key });
      newRx.push(rx);
      if (!exercise.actualSets.length || appLogged.has(rx.id)) return;
      exercise.actualSets.forEach((set, setIndex) => {
        newSets.push({
          id: `${IMPORTED_SET_PREFIX}${rx.id}-${setIndex + 1}`,
          prescriptionId: rx.id,
          studentId,
          setNo: setIndex + 1,
          isWorkingSet: true,
          loadKg: set.loadKg ?? 0,
          reps: exercise.reps ?? 0,
          rpe: set.rpe ?? 0,
          qualityOk: null,
          note: setIndex === 0 ? `試算表：${exercise.actualText}`.slice(0, 300) : "",
          completedAt: `${item.date}T10:${String(Math.min(59, index * 6 + setIndex)).padStart(2, "0")}:00.000Z`,
        });
      });
    });
  }

  newDays.sort((a, b) => a.date.localeCompare(b.date) || a.dayNo - b.dayNo);
  db.days = [...newDays, ...db.days];
  db.prescriptions.push(...newRx);
  db.setLogs.push(...newSets);

  const weekNo = sessions[0]?.weekNo ?? null;
  return {
    imported: newDays.length,
    todayKey: pickTodayKey(
      newDays.map((day) => ({ key: day.sheetKey ?? "", date: day.date })),
      options.today,
    ),
    weekNo,
    weekStart,
    notes,
  };
}
