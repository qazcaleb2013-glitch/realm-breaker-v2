import type { HistoryBody, HistoryExercise, HistorySession, HistorySet, HistoryTab } from "@/lib/history-import";

/**
 * 舊試算表（Google Sheets get_values 的列陣列）→ 歷史課表。純函式、best-effort。
 *
 * 認得的版面：
 * 1. 舊式：含「組數」的列是表頭，依表頭找 動作／組數／次數／重量／RPE／使用重量／備註。每個表頭開新的一週，
 *    動作欄左邊的日標籤（1、D1…）變了就開新的一堂，沒有日標籤的分頁以空白列切課。
 * 2. REALM BREAKER 12 週日誌：「WEEK n」列開新的一週、「DAY n」列開新的一堂，表頭有 目標RPE／建議重量／實際重量。
 *
 * 實際做了什麼：
 * - 分頁有「實際重量」欄，或「使用重量」欄真的有填 → 只收至少有一個動作填了實際重量的課；沒填實際的動作沿用建議重量。
 * - 否則（像冠霖的表）把「重量」欄當成紀錄。
 * - 「RPE」欄是教練寫的目標，存成 targetRpe，不算成學員回報的 RPE。學員回報的 RPE 只來自實際重量裡的「@6」。
 */

export interface ParseOptions {
  /** 沒有表頭的分頁可以指定欄位（0 起）。 */
  columns?: Partial<Columns>;
  /** 只看前 N 欄（右邊另外貼了一張表的分頁） */
  maxCol?: number;
}

export interface Columns {
  label: number;
  exercise: number;
  sets: number;
  reps: number;
  plannedLoad: number;
  actualLoad: number;
  targetRpe: number;
  note: number;
  week: number;
  day: number;
}

export interface ParsedTab extends HistoryTab {
  /** 這個分頁的實際重量欄有沒有在用（決定只收有填的課） */
  actualMode: boolean;
}

const clean = (c: unknown) => String(c ?? "").replace(/﻿/g, "").trim();
const squash = (c: string) => c.replace(/\s+/g, "");

export function headerColumns(row: string[]): Columns | null {
  const cells = row.map((c) => squash(clean(c)));
  const sets = cells.findIndex((c) => c === "組數" || c === "組");
  if (sets < 0) return null;
  const find = (re: RegExp) => cells.findIndex((c) => re.test(c));
  const reps = find(/^(次數|下)$/);
  if (reps < 0) return null;
  let exercise = find(/^動作(項目)?$/);
  if (exercise < 0) exercise = sets - 1;
  let plannedLoad = find(/^(建議重量|目標重量|重量)/);
  let label = -1;
  // 迦勒式：「D1 w1 組 下 % rpe」，重量在 D 標籤那一欄
  if (plannedLoad < 0 && /^D\d+$/i.test(cells[exercise - 1] ?? "")) {
    plannedLoad = exercise - 1;
    label = exercise - 1;
  }
  return {
    label,
    exercise,
    sets,
    reps,
    plannedLoad,
    actualLoad: find(/^(實際重量|使用重量)/),
    targetRpe: find(/^(目標)?rpe$/i),
    note: find(/^(身體狀態\/)?(備註|備注|提示)/),
    week: find(/^週次$/),
    day: find(/^(訓練天|天數)$/),
  };
}

const WEEK_ROW = /^(?:[A-Z]輪\s*·\s*)?WEEK\s*\d+/i;
const DAY_ROW = /^(?:[A-Z]輪\s*·\s*)?DAY\s*\d+/i;

function firstCell(row: string[]): string {
  return row.map(clean).find(Boolean) ?? "";
}

/** "8"、"8+"、"8-12"、"8到12" → 8；"Amrap"、"1分鐘"、"依RPE" → null */
export function parseReps(raw: string): number | null {
  const s = clean(raw);
  if (/分鐘|min|amrap|秒/i.test(s)) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const v = Math.round(Number(m[1]));
  return v > 0 && v <= 100 ? v : null;
}

/** "6"、"Rpe6"、"5-6"→5.5、"6+"→6.5、"≤5"→5、"7到8"→7.5。超出 1–10 視為無。 */
export function parseRpe(raw: string): number | null {
  const s = clean(raw).replace(/rpe|目標|[<≤@]/gi, "").replace(/到/g, "-").trim();
  if (!s) return null;
  let m = s.match(/^(\d+(?:\.\d+)?)\s*[-~–]\s*(\d+(?:\.\d+)?)$/);
  let v: number | null = null;
  if (m) v = (Number(m[1]) + Number(m[2])) / 2;
  else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*([+-])?$/))) v = Number(m[1]) + (m[2] === "+" ? 0.5 : m[2] === "-" ? -0.5 : 0);
  if (v === null || v < 1 || v > 10) return null;
  return Math.round(v * 2) / 2;
}

const MAX_KG = 450;
const round25 = (v: number) => Math.round(v / 2.5) * 2.5;
const kg = (v: number) => (v > 0 && v <= MAX_KG ? Math.round(v * 100) / 100 : null);

export interface LoadParse {
  loads: (number | null)[];
  reps: (number | null)[];
  rpes: (number | null)[];
  notes: string[];
}

/**
 * 實際重量儲存格 → 每組重量／次數／RPE。
 * "130/135/140 @4/4-5/5"、"105,100"、"190*6 @6"（190 做 6 組）、"96 2x10 @4 / Amrap x30"、
 * "35kg x2 @6"（兩顆啞鈴，不是兩組）、"60;28"（磅;公斤，取後者）、"50lbs"（換算公斤）、"BW @6"（自重，重量空白）。
 */
/** 試算表把「7-8-8」自動變成日期「2007-8-8」，還原回每組重量。 */
const undoDate = (s: string) => s.replace(/^20(0\d|1[0-2])-(\d{1,2})-(\d{1,2})$/, (_, a: string, b: string, c: string) => `${Number(a)}-${b}-${c}`);

/** 「20-22.5-22.5」「25*10-20*10-15」「5-5-Bw」：三個以上用 - 連起來＝每組各一個重量（*N＝那組做 N 下）。 */
const DASH_PART = String.raw`(?:\d+(?:\.\d+)?|bw)(?:[*x×]\d+)?`;
const DASH_LIST = new RegExp(`^${DASH_PART}(?:-${DASH_PART}){2,}$`, "i");
function dashList(tok: string): { load: number | null; reps: number | null }[] | null {
  if (!DASH_LIST.test(tok)) return null;
  return tok.split("-").map((part) => {
    const m = part.match(/^(\d+(?:\.\d+)?|bw)(?:[*x×](\d+))?$/i)!;
    return { load: /bw/i.test(m[1]) ? null : kg(Number(m[1])), reps: m[2] ? Number(m[2]) : null };
  });
}

/** 「1組：Bw、2～3組：25lbs」「2set：20、1set：27」：N組＝做 N 組，a～b組＝第 a 到 b 組。 */
const SET_SEGMENT = /(\d+)(?:\s*[～~\-–]\s*(\d+))?\s*(?:組|sets?(?![\s\d]*\d))\s*[:：]?\s*([^、，,;；]+)/gi;

export function parseActual(raw: string, prevLoad: number | null): LoadParse {
  const notes: string[] = [];
  let s = undoDate(clean(raw)).replace(/[（(][^）)]*[）)]?/g, " ");
  let segmented = false;
  s = s.replace(SET_SEGMENT, (_, a: string, b: string | undefined, val: string) => {
    segmented = true;
    const count = b ? Number(b) - Number(a) + 1 : Number(a);
    return ` ${Array.from({ length: Math.max(1, Math.min(count, 20)) }, () => val.trim()).join(" ")} `;
  });
  // 分段寫法只在最後寫一次單位（「1組：25、2組：50lbs」）時，整格都用那個單位
  const allLbs = segmented && /lbs?|磅/i.test(s) && !/kg|公斤/i.test(s);
  s = s.replace(/set\s*[\d,，]+\s*[:：]/gi, " ");
  s = s.replace(/(?:bw|自重)\s*\+\s*(\d+(?:\.\d+)?)\s*(?:kg|公斤)?|(\d+(?:\.\d+)?)\s*(?:kg|公斤)?\s*\+\s*(?:bw|自重)/gi, (_, x: string, y: string) => {
    const note = `自重加 ${x ?? y} kg（重量只記自重）`;
    if (!notes.includes(note)) notes.push(note);
    return " bw ";
  });
  const rpes: (number | null)[] = [];
  s = s.replace(/@\s*([\d.\s\-~–/]+)/g, (_, list: string) => {
    for (const part of list.split("/")) {
      const r = parseRpe(part);
      if (part.trim()) rpes.push(r);
    }
    return " ";
  });
  const loads: (number | null)[] = [];
  const reps: (number | null)[] = [];
  let amrap: number | null = null;
  s = s.replace(/amrap\s*[x×*]?\s*(\d+)/gi, (_, n: string) => {
    amrap = Number(n);
    return " ";
  });
  s = s.replace(/(\d+(?:\.\d+)?)\s*(kg|公斤|lbs?|磅)\s*[x×*]\s*2\b/gi, "$1$2"); // 兩手各一顆
  s = s.replace(/(\d+(?:\.\d+)?)\s*;\s*(\d+(?:\.\d+)?)/g, "$2"); // 磅;公斤
  let last: number | null = prevLoad;
  for (const tok of s.split(/[\s,，、/]+/).filter(Boolean)) {
    const list = dashList(tok);
    if (list) {
      for (const set of list) {
        loads.push(set.load);
        reps.push(set.reps);
        if (set.load !== null) last = set.load;
      }
      continue;
    }
    let m = tok.match(/^(\d+)[x×*](\d+)$/);
    if (m && last !== null && loads.length) {
      // 「96 2x10」：上一個重量做 N 組 M 下
      const n = Number(m[1]);
      loads.pop();
      reps.pop();
      for (let i = 0; i < n; i += 1) {
        loads.push(last);
        reps.push(Number(m[2]));
      }
      continue;
    }
    m = tok.match(/^(\d+(?:\.\d+)?)(?:\s*[-~–]\s*(\d+(?:\.\d+)?))?(kg|公斤|lbs?|磅)?(?:[x×*](\d+))?$/i);
    if (m) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      let v = (a + b) / 2;
      if ((m[3] && /lb|磅/i.test(m[3])) || (!m[3] && allLbs)) v = round25(v * 0.4536);
      const count = m[4] ? Number(m[4]) : 1;
      const w = kg(v);
      for (let i = 0; i < Math.min(count, 20); i += 1) {
        loads.push(w);
        reps.push(null);
      }
      if (w !== null) last = w;
      continue;
    }
    if (/^(bw|自重|自體重|徒手)$/i.test(tok)) {
      loads.push(null);
      reps.push(null);
    }
  }
  if (amrap !== null) {
    loads.push(last);
    reps.push(amrap);
    notes.push(`最後一組 AMRAP ${amrap} 下`);
  }
  return { loads, reps, rpes, notes };
}

/**
 * 建議重量（或舊式「重量」欄）→ 每組重量。"150 145 145"、"100 90*3"、"180-190"（取中）、
 * "*0.85"、"90%"、"0.8"（同動作上一個重量的百分比）。
 */
export function parsePlanned(raw: string, prevLoad: number | null): (number | null)[] {
  const out: (number | null)[] = [];
  let last = prevLoad;
  const lbs = /lbs?|磅/i.test(raw);
  for (const tok of undoDate(clean(raw)).replace(/kg|公斤|lbs?|磅/gi, "").split(/[\s,，、/]+/).filter(Boolean)) {
    const list = dashList(tok);
    if (list) {
      for (const set of list) {
        const w = set.load === null ? null : kg(lbs ? round25(set.load * 0.4536) : set.load);
        out.push(w);
        if (w !== null) last = w;
      }
      continue;
    }
    let m = tok.match(/^[*×x]\s*(\d*\.?\d+)$/) ?? tok.match(/^(0?\.\d+|0)$/);
    let pct: number | null = null;
    if (m) {
      pct = Number(m[1]);
      if (pct > 0 && pct < 0.3) pct *= 10; // *.08 → 0.8
    } else if ((m = tok.match(/^(\d+(?:\.\d+)?)%$/))) pct = Number(m[1]) / 100;
    if (pct !== null) {
      out.push(pct > 0 && pct < 1.2 && last !== null ? round25(last * pct) : null);
      continue;
    }
    m = tok.match(/^(\d+(?:\.\d+)?)(?:\s*[-~–]\s*(\d+(?:\.\d+)?))?(?:[x×*](\d+))?$/);
    if (m) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      const w = kg(lbs ? round25(((a + b) / 2) * 0.4536) : (a + b) / 2);
      for (let i = 0; i < Math.min(m[3] ? Number(m[3]) : 1, 20); i += 1) out.push(w);
      if (w !== null) last = w;
    }
  }
  return out;
}

/** "深蹲 · 容量日 第1組" → "深蹲"、"SSB深蹲 (Top組)" → "SSB深蹲"、"低槓深蹲（量組）" → "低槓深蹲"。 */
export function normalizeExercise(raw: string): string {
  const s = clean(raw)
    .replace(/\s*[·・]\s.*$/, "")
    .replace(/\s*[（(][^）)]*[）)]?\s*/g, " ")
    .replace(/\s*第\s*\d+\s*組$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return s || clean(raw);
}

interface Draft {
  weekIndex: number;
  weekLabel: string;
  dayLabel: string;
  exercises: (HistoryExercise & { hasActual: boolean })[];
}

export function parseTab(tab: string, rows: unknown[][], opts: ParseOptions = {}): ParsedTab {
  const grid = rows.map((r) => (r ?? []).slice(0, opts.maxCol ?? 999).map(clean));
  const hasWeekRows = grid.some((r) => WEEK_ROW.test(firstCell(r)));
  const hasDayRows = grid.some((r) => DAY_ROW.test(firstCell(r)));
  let cols: Columns | null = opts.columns ? ({ label: -1, plannedLoad: -1, actualLoad: -1, targetRpe: -1, note: -1, week: -1, day: -1, exercise: 1, sets: 2, reps: 3, ...opts.columns } as Columns) : null;

  // 先看整頁：實際重量欄有沒有在用
  let actualHeader = false;
  let actualFilled = false;
  {
    let c: Columns | null = cols;
    for (const r of grid) {
      const h = headerColumns(r);
      if (h) {
        c = h;
        if (h.actualLoad >= 0 && /實際重量/.test(squash(r[h.actualLoad] ?? ""))) actualHeader = true;
        continue;
      }
      if (c && c.actualLoad >= 0 && clean(r[c.actualLoad]) && clean(r[c.exercise] ?? "") !== "動作") actualFilled = true;
    }
  }
  const actualMode = actualHeader || actualFilled;

  const sessions: Draft[] = [];
  let weekIndex = -1;
  let weekLabel = "";
  let pendingDay = "";
  let current: Draft | null = null;
  let lastEx: Draft["exercises"][number] | null = null;
  let lastWeekCell = "";

  const close = () => {
    if (current) {
      const keep = current.exercises.filter((e) => e.sets.length);
      const done = actualMode ? keep.some((e) => e.hasActual) : keep.length > 0;
      if (done) sessions.push({ ...current, exercises: keep });
    }
    current = null;
    lastEx = null;
  };
  const newWeek = (label: string) => {
    weekIndex += 1;
    weekLabel = label || `段 ${weekIndex + 1}`;
  };

  for (const row of grid) {
    const first = firstCell(row);
    const header = headerColumns(row);
    if (header) {
      if (!hasDayRows) close();
      cols = header;
      if (!hasWeekRows && header.week < 0) newWeek(row.slice(0, header.exercise).find(Boolean) ?? "");
      continue;
    }
    if (WEEK_ROW.test(first) && (!cols || !clean(row[cols.sets]))) {
      close();
      newWeek(first.split(/\s*·\s*/)[0].replace(/\s+/g, " "));
      pendingDay = "";
      continue;
    }
    if (DAY_ROW.test(first) && (!cols || !clean(row[cols.sets]))) {
      close();
      pendingDay = (first.match(/DAY\s*\d+/i)?.[0] ?? first).replace(/\s+/g, " ").toUpperCase();
      continue;
    }
    if (!cols) continue;
    if (row.every((c) => !c)) {
      if (!hasDayRows && !blockUsesLabels(grid, grid.indexOf(row), cols)) close();
      continue;
    }
    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    // 週次欄（Cheuk lun 那種一列一動作的計畫表）
    if (cols.week >= 0) {
      const w = cell(cols.week);
      if (w && w !== lastWeekCell) {
        close();
        newWeek(w);
        lastWeekCell = w;
      }
    }
    let label = "";
    if (cols.day >= 0) label = cell(cols.day);
    else if (!hasDayRows) label = row.slice(0, cols.exercise).filter((_, i) => i !== cols!.plannedLoad && i !== cols!.week).find(Boolean) ?? "";
    if (cols.label >= 0) label = ""; // 迦勒式的 D 標籤欄其實放重量
    if (label && current && current.exercises.length && current.dayLabel && label !== current.dayLabel) close();
    if (!current) {
      if (weekIndex < 0) newWeek("");
      current = { weekIndex, weekLabel, dayLabel: label || pendingDay, exercises: [] };
    } else if (label && !current.dayLabel) current.dayLabel = label;

    const rawName = cell(cols.exercise);
    const setsRaw = cell(cols.sets);
    const repsRaw = cell(cols.reps);
    if (!rawName && !setsRaw && !repsRaw) continue;
    if (/^動\s*作/.test(rawName)) continue;
    if (!rawName && !lastEx) continue;
    const name = rawName ? normalizeExercise(rawName) : lastEx!.exercise;
    let ex: Draft["exercises"][number];
    if (lastEx && (!rawName || name === lastEx.exercise)) ex = lastEx;
    else {
      ex = { exercise: name.slice(0, 60), scheme: "standard", notes: [], sets: [], targetRpe: null, hasActual: false };
      current.exercises.push(ex);
      lastEx = ex;
    }
    if (!setsRaw && !repsRaw) continue;
    if (/mrs/i.test(setsRaw)) ex.scheme = "3mrs";
    const reps = parseReps(repsRaw);
    const actualRaw = cell(cols.actualLoad);
    const prev = [...ex.sets].reverse().find((s) => s.loadKg !== null)?.loadKg ?? null;
    const actual = actualMode && actualRaw ? parseActual(actualRaw, prev) : null;
    if (reps === null && !actual?.reps.some((r) => r !== null)) {
      if (repsRaw) ex.notes.push(`次數「${repsRaw}」無法當作次數，略過`);
      continue;
    }
    const tRpe = parseRpe(cell(cols.targetRpe));
    if (tRpe !== null) ex.targetRpe = Math.max(ex.targetRpe ?? 0, tRpe);
    if (reps !== null && repsRaw !== String(reps)) ex.notes.push(`次數：${repsRaw}`);
    const note = cols.note >= 0 ? cell(cols.note) : "";
    if (note) ex.notes.push(note.slice(0, 120));

    const setsNum = Number(setsRaw.match(/^(\d+)/)?.[1] ?? 0);
    let loads: (number | null)[];
    let repsList: (number | null)[] = [];
    let rpes: (number | null)[] = [];
    if (actual && (actual.loads.length || actual.rpes.length)) {
      ex.hasActual = true;
      loads = actual.loads;
      repsList = actual.reps;
      rpes = actual.rpes;
      ex.notes.push(...actual.notes);
    } else {
      const plannedRaw = cell(cols.plannedLoad);
      loads = parsePlanned(plannedRaw, prev);
      if (plannedRaw && !loads.length && !/依|自重|rpe/i.test(plannedRaw)) ex.notes.push(`重量「${plannedRaw}」無法解析`);
      if (actualMode && plannedRaw && loads.length) ex.notes.push("沒填實際重量，用建議重量");
      if (actualMode && actualRaw && !actual?.loads.length) ex.notes.push(`實際重量「${actualRaw}」無法解析`);
    }
    const n = Math.min(Math.max(setsNum, loads.length, 1), 20);
    for (let i = 0; i < n; i += 1) {
      const loadKg = loads.length ? (loads[i] ?? loads[loads.length - 1]) : null;
      const r = repsList[i] ?? reps ?? repsList.find((x) => x !== null) ?? null;
      const rpe = rpes.length === 1 ? rpes[0] : (rpes[i] ?? null);
      ex.sets.push({ loadKg, reps: r, rpe });
    }
  }
  close();

  const out: HistorySession[] = sessions.map((s) => ({
    weekIndex: s.weekIndex,
    weekLabel: s.weekLabel,
    dayLabel: s.dayLabel,
    exercises: s.exercises.map((e) => ({
      exercise: e.exercise,
      scheme: e.scheme,
      notes: [...new Set(e.notes)].slice(0, 6),
      sets: e.sets as HistorySet[],
      ...(e.targetRpe ? { targetRpe: e.targetRpe } : {}),
    })),
  }));
  return { tab, phase: null, sessions: out, actualMode };
}

/** 同一表頭區塊內，往前找最近的資料列是否有日標籤。 */
function blockUsesLabels(rows: string[][], index: number, cols: Columns): boolean {
  for (let i = index - 1; i >= 0; i -= 1) {
    const r = rows[i];
    if (headerColumns(r)) return false;
    if (r.every((c) => !c)) continue;
    return r.slice(0, cols.exercise).some((c, j) => Boolean(c) && j !== cols.plannedLoad && j !== cols.week);
  }
  return false;
}

/** 一堂課的指紋：動作名稱和每組重量。拿來判斷「本週（原始）」是不是其他分頁的複本。 */
export function sessionFingerprint(s: HistorySession): string {
  return s.exercises.map((e) => `${e.exercise}:${e.sets.map((x) => x.loadKg ?? "-").join(",")}`).join("|");
}

/** "9h 30m"→9.5、"7hr(87分）"→7、"7h13"→7.2、"8.5"→8.5 */
export function parseSleep(raw: string): number | null {
  const s = clean(raw).replace(/[（(].*$/, "");
  let m = s.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|小時)\s*(\d+)?/i);
  if (m) return Math.round((Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0)) * 10) / 10;
  m = s.match(/^(\d+(?:\.\d+)?)$/);
  if (m && Number(m[1]) > 0 && Number(m[1]) < 16) return Number(m[1]);
  return null;
}

const num = (raw: string, lo: number, hi: number) => {
  const m = clean(raw).match(/^(\d+(?:\.\d+)?)/);
  const v = m ? Number(m[1]) : NaN;
  return v >= lo && v <= hi ? v : null;
};

/**
 * 體成分／生活紀錄分頁 → 每日紀錄。只收有年份的日期（"27/7/2026" 日/月/年、"2026/7/27"、"2026-07-27"），
 * 沒有年份的（"10/5"）不猜，回傳略過幾筆。
 */
export function parseBodyTab(rows: unknown[][]): { body: HistoryBody[]; skippedNoYear: number } {
  const grid = rows.map((r) => (r ?? []).map(clean));
  const hi = grid.findIndex((r) => r.some((c) => c === "日期") && r.some((c) => /^體重/.test(c)));
  if (hi < 0) return { body: [], skippedNoYear: 0 };
  const h = grid[hi].map(squash);
  const col = (re: RegExp) => h.findIndex((c) => re.test(c));
  const c = {
    date: col(/^日期$/), weight: col(/^體重/), waist: col(/^腰圍/), sleep: col(/^睡眠時/), steps: col(/^步數/),
    hr: col(/^(靜態|靜息)(心率|心律|心跳)/), hrv: col(/^HRV/i),
  };
  const body: HistoryBody[] = [];
  let skippedNoYear = 0;
  for (const r of grid.slice(hi + 1)) {
    const d = r[c.date] ?? "";
    if (!d) continue;
    const g = (i: number) => (i >= 0 ? r[i] ?? "" : "");
    const rec = {
      bodyweightKg: num(g(c.weight), 30, 250), waistCm: num(g(c.waist), 40, 200), sleepHours: parseSleep(g(c.sleep)),
      restingHrBpm: num(g(c.hr), 30, 120), hrvMs: num(g(c.hrv), 5, 250), steps: num(g(c.steps), 0, 100000),
    };
    if (Object.values(rec).every((v) => v === null)) continue;
    let iso: string | null = null;
    let m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    else if ((m = d.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/))) iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    if (!iso || Number.isNaN(Date.parse(iso))) {
      skippedNoYear += 1;
      continue;
    }
    body.push({ date: iso, ...rec });
  }
  return { body, skippedNoYear };
}
