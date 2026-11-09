/**
 * 「本週」分頁解析。純函式、best-effort。
 *
 * 兩種常見版面：
 * 1. WEEK N / DAY N（小呂、仲哲）。每個 DAY 是同一週裡的一堂；DAY 底下重複的「組數」表頭
 *    只是欄位，不會另開一週。
 * 2. 表頭帶 W1、前面欄位是日編號（Lo、Gibson、冠霖舊表）。週次看 W 標記，不看表頭出現幾次。
 *
 * 解析不了的列記在 notes，不丟例外。空表回傳零堂。
 */
import { parseLoadTokens, parseRpe } from "@/lib/imports/sheet-log-parser";
import { parseActual, parseRange, parseTarget } from "@/lib/imports/rb-program-parser";

export interface WeekExercise {
  name: string;
  setsMin: number;
  setsMax: number;
  reps: number | null;
  repsText: string;
  targetRpe: number | null;
  loadMinKg: number | null;
  loadMaxKg: number | null;
  scheme: "standard" | "3mrs";
  cue: string;
  actualText: string;
  actualSets: { loadKg: number | null; rpe: number | null }[];
  /** 試算表「上次重量／上次RPE」。沒有這兩欄就是 null，改由資料庫歷史補。 */
  previousLoadKg: number | null;
  previousRpe: number | null;
  cells?: { row: number; actualCol: number; lastLoadCol: number; lastRpeCol: number };
  /** 「動作」欄所在的列與欄（0 起），用來讀試算表底色判斷級別。 */
  nameAt?: { row: number; col: number };
  tier?: 1 | 2 | 3;
}

export interface WeekSession {
  weekNo: number;
  dayNo: number;
  title: string;
  done: boolean;
  exercises: WeekExercise[];
}

export interface WeekParseResult {
  layout: "week-day" | "compact" | "empty";
  sessions: WeekSession[];
  notes: string[];
  /** 表頭有實際重量欄，才看得出哪一週還沒做完。 */
  hasActualColumn: boolean;
}

interface Columns {
  exercise: number;
  sets: number;
  reps: number;
  load: number;
  rpe: number;
  note: number;
  actual: number;
  lastLoad: number;
  lastRpe: number;
  lastTarget: number;
  previousLoad: number;
  previousRpe: number;
}

const NOTE_LIMIT = 30;

function fold(value: unknown): string {
  const raw = value == null ? "" : String(value);
  let out = "";
  for (const ch of raw) {
    const code = ch.codePointAt(0)!;
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
    else if (code === 0x3000) out += " ";
    else out += ch;
  }
  return out.replace(/[\r\n]+/g, " ").replace(/[ \t]+/g, " ").trim();
}

function pushNote(notes: string[], text: string) {
  if (notes.length < NOTE_LIMIT) notes.push(text);
  else if (notes.length === NOTE_LIMIT) notes.push("其餘略過的列不再逐條列出。");
}

function columnsOf(row: string[]): Columns | null {
  const sets = row.findIndex((cell) => cell === "組數");
  if (sets < 0) return null;
  const find = (re: RegExp) => row.findIndex((cell) => re.test(cell));
  const named = find(/^動作(名稱)?$/);
  const suggested = find(/^建議重量/);
  let load = suggested >= 0 ? suggested : row.findIndex((cell) => /^重量/.test(cell) && !/實際|末組|使用/.test(cell));
  if (load < 0) load = row.findIndex((cell) => /重量/.test(cell) && !/實際|末組|使用/.test(cell));
  const targetRpe = find(/^目標\s*rpe$/i);
  const plainRpe = find(/^rpe$/i);
  return {
    exercise: named >= 0 ? named : Math.max(0, sets - 1),
    sets,
    reps: find(/^次數/),
    load,
    rpe: targetRpe >= 0 ? targetRpe : plainRpe,
    note: find(/備註/),
    actual: find(/^實際重量|^使用重量/),
    lastLoad: find(/^末組重量/),
    lastRpe: find(/^末組\s*rpe$/i),
    lastTarget: find(/^末組目標/),
    previousLoad: find(/^上次重量/),
    previousRpe: find(/^上次\s*rpe$/i),
  };
}

function weekMarker(cell: string): number | null {
  const match = cell.match(/^WEEK\s*(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

function dayMarker(cell: string): { day: number; title: string } | null {
  const match = cell.match(/^DAY\s*(\d+)\b\s*(.*)$/i);
  if (!match) return null;
  return { day: Number(match[1]), title: match[2].replace(/^[\s·・\-–—:：]+/, "").trim() };
}

function compactWeek(cell: string): number | null {
  const match = cell.match(/^W(?:EEK)?\s*(\d+)$/i);
  return match ? Number(match[1]) : null;
}

function dayNumber(cell: string): number | null {
  if (compactWeek(cell) != null || weekMarker(cell) != null) return null;
  const match = cell.match(/^(?:day|d|第)?\s*(\d{1,2})\s*(?:日|天)?$/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 14 ? n : null;
}

const round25 = (value: number) => Math.round(value / 2.5) * 2.5;

function interpretLoad(raw: string, prev: number | null): { min: number | null; max: number | null; prev: number | null; notes: string[] } {
  const notes: string[] = [];
  const text = raw.replace(/kg/gi, "").trim();
  if (!text) return { min: null, max: null, prev, notes };
  if (/^[\d.]+\s*[-–—~～]\s*[\d.]+$/.test(text) || /^\d+(?:\.\d+)?$/.test(text)) {
    const range = parseRange(text);
    if (range) return { min: range[0], max: range[1], prev: range[1], notes };
  }
  const tokens = parseLoadTokens(text);
  if (!tokens.length) {
    notes.push(`重量「${raw.trim()}」無法解析`);
    return { min: null, max: null, prev, notes };
  }
  const loads: number[] = [];
  let cursor = prev;
  for (const token of tokens) {
    for (let i = 0; i < token.count; i += 1) {
      if (token.kind === "kg") {
        loads.push(token.kg);
        cursor = token.kg;
      } else if (cursor != null) {
        const next = round25(cursor * token.pct);
        loads.push(next);
        cursor = next;
      } else notes.push("百分比重量找不到參考重量");
    }
  }
  if (!loads.length) return { min: null, max: null, prev: cursor, notes };
  return { min: Math.min(...loads), max: Math.max(...loads), prev: cursor, notes };
}

function parseSets(raw: string): { min: number; max: number; scheme: "standard" | "3mrs"; blank: boolean } {
  const scheme: "standard" | "3mrs" = /mrs/i.test(raw) ? "3mrs" : "standard";
  const nums = raw.match(/\d+/g)?.map(Number) ?? [];
  if (!nums.length) return { min: 1, max: 1, scheme, blank: true };
  return { min: nums[0], max: nums[1] ?? nums[0], scheme, blank: false };
}

function parseReps(raw: string): { reps: number | null; text: string; skip: string | null; note: string | null } {
  const text = raw.trim();
  if (!text) return { reps: null, text: "", skip: null, note: null };
  // 計時、距離或趟數（例：90秒、15分鐘、30m、3趟）沒有次數，保留動作，寫法放進備註，不要整列略過。
  if (/分鐘|min|秒|amrap|趟|最大|\d\s*m$/i.test(text)) {
    return { reps: null, text, skip: null, note: null };
  }
  const match = text.match(/^(\d+)/);
  if (!match) return { reps: null, text, skip: `次數「${text}」無法解析，略過`, note: null };
  return { reps: Number(match[1]), text, skip: null, note: text === match[1] ? null : `次數備註：${text}` };
}

function normalizeGrid(rows: string[][]): string[][] {
  return rows.map((row, rowIndex) =>
    row.map((cell, cellIndex) => {
      const folded = fold(cell);
      if (rowIndex === 0 && cellIndex === 0 && folded.charCodeAt(0) === 0xfeff) return folded.slice(1);
      return folded;
    }),
  );
}

function mergeSessions(sessions: WeekSession[]): WeekSession[] {
  const merged: WeekSession[] = [];
  for (const session of sessions) {
    if (!session.exercises.length) continue;
    const existing = merged.find((item) => item.weekNo === session.weekNo && item.dayNo === session.dayNo);
    if (!existing) {
      merged.push({ ...session, exercises: [...session.exercises] });
      continue;
    }
    existing.exercises.push(...session.exercises);
    existing.done = existing.done || session.done;
    if (!existing.title && session.title) existing.title = session.title;
  }
  return merged.sort((a, b) => a.weekNo - b.weekNo || a.dayNo - b.dayNo);
}

function cueFrom(parts: string[]): string {
  return parts.filter(Boolean).join("；").slice(0, 200);
}

function exerciseFrom(
  row: string[],
  rowNumber: number,
  cols: Columns,
  name: string,
  prevLoad: number | null,
): { exercise: WeekExercise; prevLoad: number | null; skip: string | null } {
  const cell = (index: number) => (index >= 0 ? row[index] ?? "" : "");
  const sets = parseSets(cell(cols.sets));
  const reps = parseReps(cell(cols.reps));
  if (reps.skip) return { exercise: emptyExercise(name), prevLoad, skip: reps.skip };
  if (!cell(cols.sets) && !cell(cols.reps)) {
    return { exercise: emptyExercise(name), prevLoad, skip: "未填組數／次數，略過" };
  }
  const target = parseTarget(cell(cols.rpe));
  const cues: string[] = [];
  let targetRpe: number | null = null;
  if (target.kind === "rpe") targetRpe = target.rpe;
  else if (target.kind === "pct") cues.push(`頂組 ×${target.pct}`);
  else if (target.kind === "repeatTop") cues.push("同重量重複頂組");
  else if (target.raw) targetRpe = parseRpe(target.raw);
  if (sets.scheme === "3mrs") cues.push("3MRS");
  if (sets.blank && cell(cols.reps)) cues.push("組數空白，先以 1 組排入");
  if (reps.note) cues.push(reps.note);
  if (reps.reps == null && reps.text) cues.push(`每組 ${reps.text}`);
  const load = interpretLoad(cell(cols.load), prevLoad);
  cues.push(...load.notes);
  const note = cell(cols.note);
  if (note) cues.push(note);
  const actualText = cell(cols.actual);
  const actualSets = actualText ? parseActual(actualText, sets.min) : [];
  const exercise: WeekExercise = {
    name: name.slice(0, 80),
    setsMin: sets.min,
    setsMax: Math.max(sets.min, sets.max),
    reps: reps.reps,
    repsText: reps.text,
    targetRpe,
    loadMinKg: load.min,
    loadMaxKg: load.max,
    scheme: sets.scheme,
    cue: cueFrom(cues),
    actualText,
    actualSets,
    nameAt: { row: rowNumber, col: cols.exercise },
    previousLoadKg: numberOrNull(cell(cols.previousLoad)),
    previousRpe: cell(cols.previousRpe) ? parseRpe(cell(cols.previousRpe)) : null,
    cells:
      cols.actual >= 0
        ? {
            row: rowNumber,
            actualCol: cols.actual,
            lastLoadCol: cell(cols.lastTarget) ? cols.lastLoad : -1,
            lastRpeCol: cell(cols.lastTarget) ? cols.lastRpe : -1,
          }
        : undefined,
  };
  return { exercise, prevLoad: load.prev, skip: null };
}

function emptyExercise(name: string): WeekExercise {
  return {
    name,
    setsMin: 1,
    setsMax: 1,
    reps: null,
    repsText: "",
    targetRpe: null,
    loadMinKg: null,
    loadMaxKg: null,
    scheme: "standard",
    cue: "",
    actualText: "",
    actualSets: [],
    previousLoadKg: null,
    previousRpe: null,
  };
}

function numberOrNull(raw: string): number | null {
  const text = raw.replace(/kg/gi, "").trim();
  if (!text) return null;
  const value = Number(text.split(/[-–—~～]/)[0]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseWeekDay(rows: string[][]): WeekParseResult {
  const notes: string[] = [];
  const sessions: WeekSession[] = [];
  let weekNo = 0;
  let cols: Columns | null = null;
  let current: WeekSession | null = null;
  let hasActualColumn = false;
  let missingWeekNoted = false;
  let prevLoad: number | null = null;

  const close = () => {
    if (current && current.exercises.length) sessions.push(current);
    current = null;
    prevLoad = null;
  };

  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    const first = row.find(Boolean) ?? "";
    if (columnsOf(row)) {
      cols = columnsOf(row);
      if (cols && cols.actual >= 0) hasActualColumn = true;
      return;
    }
    const week = weekMarker(first);
    if (week != null && !row.some((cell) => cell === "組數")) {
      weekNo = week;
      return;
    }
    const day = dayMarker(first);
    if (day && !row.some((cell) => cell === "組數")) {
      close();
      if (weekNo === 0) {
        weekNo = 1;
        if (!missingWeekNoted) {
          pushNote(notes, "沒有 WEEK 標記，週次先記為 1。");
          missingWeekNoted = true;
        }
      }
      current = { weekNo, dayNo: day.day, title: day.title, done: false, exercises: [] };
      prevLoad = null;
      return;
    }
    if (!current || !cols) return;
    const name = (cols.exercise >= 0 ? row[cols.exercise] : "") ?? "";
    if (!name) return;
    const built = exerciseFrom(row, rowNumber, cols, name, prevLoad);
    if (built.skip) {
      pushNote(notes, `第 ${rowNumber} 列略過：${built.skip}`);
      return;
    }
    prevLoad = built.prevLoad;
    current.exercises.push(built.exercise);
    if (built.exercise.actualText) current.done = true;
  });
  close();
  const merged = mergeSessions(sessions);
  if (!merged.length) pushNote(notes, "有 WEEK／DAY 標記，但沒有可排的動作。");
  return { layout: "week-day", sessions: merged, notes, hasActualColumn };
}

function parseCompact(rows: string[][]): WeekParseResult {
  const notes: string[] = [];
  const sessions: WeekSession[] = [];
  let weekNo = 1;
  let cols: Columns | null = null;
  let current: WeekSession | null = null;
  let hasActualColumn = false;
  let lastName = "";
  let prevLoad: number | null = null;

  const close = () => {
    if (current && current.exercises.length) sessions.push(current);
    current = null;
    lastName = "";
    prevLoad = null;
  };

  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    const header = columnsOf(row);
    if (header) {
      cols = header;
      if (header.actual >= 0) hasActualColumn = true;
      const marked = row.map((cell) => compactWeek(cell) ?? weekMarker(cell)).find((value): value is number => value != null);
      if (marked) weekNo = marked;
      return;
    }
    if (!cols) {
      const first = row.find(Boolean) ?? "";
      const marked = weekMarker(first) ?? compactWeek(first);
      if (marked) weekNo = marked;
      return;
    }
    if (row.every((cell) => !cell)) return;
    const labels = row.slice(0, cols.exercise);
    const marked = labels.map((cell) => compactWeek(cell) ?? weekMarker(cell)).find((value): value is number => value != null);
    if (marked && marked !== weekNo) {
      close();
      weekNo = marked;
    }
    const day = labels.map(dayNumber).find((value): value is number => value != null);
    if (day && current && current.dayNo !== day) close();
    const nameCell = row[cols.exercise] ?? "";
    const setsRaw = cols.sets >= 0 ? row[cols.sets] ?? "" : "";
    const repsRaw = cols.reps >= 0 ? row[cols.reps] ?? "" : "";
    if (!nameCell && !setsRaw && !repsRaw) return;
    if (!current) current = { weekNo, dayNo: day ?? 1, title: "", done: false, exercises: [] };
    if (nameCell && nameCell !== lastName) prevLoad = null;
    const name = nameCell || lastName;
    if (!name) {
      pushNote(notes, `第 ${rowNumber} 列略過：沒有動作名稱`);
      return;
    }
    const built = exerciseFrom(row, rowNumber, cols, name, prevLoad);
    if (built.skip) {
      pushNote(notes, `第 ${rowNumber} 列略過：${built.skip}`);
      return;
    }
    lastName = name;
    prevLoad = built.prevLoad;
    current.exercises.push(built.exercise);
    if (built.exercise.actualText) current.done = true;
  });
  close();
  const merged = mergeSessions(sessions);
  if (!merged.length) pushNote(notes, "有表頭，但沒有可排的動作。");
  return { layout: "compact", sessions: merged, notes, hasActualColumn };
}

/** 判斷版面並解析。空表、只有表頭、或無法辨識時回傳零堂。 */
export function parseWeekSchedule(rows: string[][]): WeekParseResult {
  const grid = normalizeGrid(rows);
  const hasDay = grid.some((row) => {
    const first = row.find(Boolean) ?? "";
    return dayMarker(first) != null && !row.some((cell) => cell === "組數");
  });
  if (hasDay) return parseWeekDay(grid);
  if (grid.some((row) => row.some((cell) => cell === "組數"))) return parseCompact(grid);
  return {
    layout: "empty",
    sessions: [],
    notes: ["分頁「本週」沒有課表（找不到 DAY 或「組數」表頭）。"],
    hasActualColumn: false,
  };
}

/**
 * 從整份「本週」挑出要排進日曆的那一週。
 * 有實際重量時用第一個還沒填的週；否則多週又無法判斷進度時用第一週，並在 notes 說明。
 * `preferredWeek` 由教練指定時以指定週為準。
 */
export function selectScheduleWeek(result: WeekParseResult, preferredWeek?: number): { sessions: WeekSession[]; notes: string[] } {
  const notes = [...result.notes];
  if (!result.sessions.length) return { sessions: [], notes };
  const weeks = [...new Set(result.sessions.map((session) => session.weekNo))].sort((a, b) => a - b);
  if (preferredWeek != null) {
    const picked = result.sessions.filter((session) => session.weekNo === preferredWeek);
    if (!picked.length) notes.push(`指定的第 ${preferredWeek} 週在「本週」裡沒有課，沒有匯入。`);
    return { sessions: picked, notes };
  }
  if (weeks.length === 1) return { sessions: result.sessions, notes };
  const knowsProgress = result.hasActualColumn || result.sessions.some((session) => session.done);
  if (knowsProgress) {
    const unfinished = result.sessions.find((session) => !session.done);
    const week = unfinished ? unfinished.weekNo : weeks[weeks.length - 1];
    notes.push(`「本週」含第 ${weeks.join("、")} 週，已採用${unfinished ? "尚未做完的" : ""}第 ${week} 週。`);
    return { sessions: result.sessions.filter((session) => session.weekNo === week), notes };
  }
  notes.push(`「本週」含第 ${weeks.join("、")} 週，沒有實際重量可判斷進度，先匯入第 ${weeks[0]} 週。同步時可指定週次。`);
  return { sessions: result.sessions.filter((session) => session.weekNo === weeks[0]), notes };
}
