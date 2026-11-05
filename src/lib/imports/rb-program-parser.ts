/**
 * Realm Breaker 境破訓練系統試算表解析（例：「小呂 / 境界滅殺者.改」）。純函式。
 *
 * 版面：
 *   WEEK 5 · …            → 新的一週
 *   DAY 1　深蹲量組 + …     → 新的一堂
 *   日期 | 動作 | 組數 | 次數 | 目標RPE | 建議重量(kg) | 實際重量(kg) | 身體狀態／備註 | 末組重量 | 末組RPE | 末組目標RPE
 *   （動作列）
 * 依表頭文字找欄位，不寫死欄序。
 */

export type RbTarget =
  | { kind: "rpe"; rpe: number }
  /** 頂組的百分比（×0.90） */
  | { kind: "pct"; pct: number }
  /** 同重量重複頂組 */
  | { kind: "repeatTop" }
  | { kind: "none"; raw: string };

export interface RbActualSet {
  loadKg: number | null;
  rpe: number | null;
}

export interface RbExercise {
  name: string;
  setsMin: number;
  setsMax: number;
  /** 次數；「40秒」這類時間項為 null，原字串在 repsText */
  reps: number | null;
  repsText: string;
  target: RbTarget;
  loadMinKg: number | null;
  loadMaxKg: number | null;
  /** 學生填的實際重量原字串，例如「210 @6.5/6/6」 */
  actualText: string;
  actualSets: RbActualSet[];
  note: string;
  lastLoadKg: number | null;
  lastRpe: number | null;
  lastTargetRpe: number | null;
  /** 在試算表上的位置（寫回用）：row 從 1 起，欄號從 0 起；沒有該欄為 -1 */
  cells: { row: number; actualCol: number; lastLoadCol: number; lastRpeCol: number };
}

export interface RbSession {
  weekNo: number;
  dayNo: number;
  title: string;
  exercises: RbExercise[];
  /** 任何一個動作有填實際重量 */
  done: boolean;
}

export interface RbProgram {
  title: string;
  sessions: RbSession[];
}

const num = (s: string) => {
  const m = s.replace(/[，,]/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};

/**
 * RPE 字串 → 數字。「6.5-7」「@6.5-7」取較高值（照試算表說明），「@6 」去掉符號。
 * 超出 1–10 或無法解析回傳 null。
 */
export function parseRbRpe(raw: string): number | null {
  const s = raw.replace(/[@＠\s]/g, "");
  if (!s) return null;
  const values = s.split(/[-~～]/).map((part) => Number(part)).filter((v) => Number.isFinite(v));
  if (!values.length || values.length !== s.split(/[-~～]/).length) return null;
  const v = Math.max(...values);
  if (v < 1 || v > 10) return null;
  return Math.round(v * 2) / 2;
}

/** 「187.5–197.5」→ [187.5, 197.5]；單一數字 → [x, x]。 */
export function parseRange(raw: string): [number, number] | null {
  const parts = raw.split(/[–—~～-]/).map((p) => Number(p.trim())).filter((v) => Number.isFinite(v) && v > 0);
  if (parts.length === 2) return [Math.min(...parts), Math.max(...parts)];
  if (parts.length === 1) return [parts[0], parts[0]];
  return null;
}

export function parseTarget(raw: string): RbTarget {
  const s = raw.trim();
  const pct = s.match(/^[×x*]\s*(\d*\.?\d+)$/i);
  if (pct) return { kind: "pct", pct: Number(pct[1]) };
  if (/重複\s*top/i.test(s)) return { kind: "repeatTop" };
  const rpe = parseRbRpe(s);
  return rpe !== null ? { kind: "rpe", rpe } : { kind: "none", raw: s };
}

/**
 * 實際重量 → 每組。學生寫法：
 *   「190*6 @6」         190 做 6 組，RPE 6
 *   「210 @6.5/6/6」     210 做 3 組，各組 RPE
 *   「105/110 @6/6.5」   兩組不同重量
 *   「60/65*2 @6/6.5/7」 60 一組、65 兩組
 *   「Bw @6.5」「X」      沒有重量／沒做
 * 括號裡的文字視為備註。無法解析的回傳空陣列。
 */
export function parseActual(raw: string, setsHint: number): RbActualSet[] {
  const text = raw.replace(/[（(][^）)]*[）)]?/g, "").trim();
  if (!text || /^x$/i.test(text)) return [];
  const [loadPart, rpePart = ""] = text.split(/[@＠]/);
  const rpes = rpePart
    .split("/")
    .map((r) => parseRbRpe(r))
    .filter((r): r is number => r !== null);

  const loads: (number | null)[] = [];
  const trimmed = loadPart.trim();
  if (/^bw$/i.test(trimmed)) loads.push(null);
  else {
    for (const token of trimmed.split("/").map((t) => t.trim()).filter(Boolean)) {
      const m = token.match(/^(\d+(?:\.\d+)?)(?:\s*\+\s*(\d+(?:\.\d+)?))?(?:\s*[-–]\s*(\d+(?:\.\d+)?))?(?:\s*\*\s*(\d+))?$/);
      if (!m) return [];
      const base = Number(m[1]) + (m[2] ? Number(m[2]) : 0);
      if (m[3]) {
        // 「197.5-207.5」：從低爬到高，各記一組
        loads.push(base, Number(m[3]));
        continue;
      }
      const count = m[4] ? Number(m[4]) : 1;
      for (let i = 0; i < count; i += 1) loads.push(base);
    }
  }
  if (!loads.length) return [];

  // 有寫組數（*N）或多個重量：照寫的組數。只寫一個重量：視為每組都這個重量，組數取處方下限。
  const explicitCount = /\*\s*\d+/.test(trimmed) || loads.length > 1;
  const n = explicitCount ? Math.max(loads.length, rpes.length) : Math.max(rpes.length, setsHint, 1);
  const out: RbActualSet[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({
      loadKg: loads[Math.min(i, loads.length - 1)] ?? null,
      rpe: rpes.length ? rpes[Math.min(i, rpes.length - 1)] : null,
    });
  }
  return out;
}

interface Columns {
  name: number;
  sets: number;
  reps: number;
  target: number;
  load: number;
  actual: number;
  note: number;
  lastLoad: number;
  lastRpe: number;
  lastTarget: number;
}

function headerColumns(row: string[]): Columns | null {
  const find = (re: RegExp) => row.findIndex((c) => re.test((c ?? "").trim()));
  const name = find(/^動作$/);
  const sets = find(/^組數$/);
  if (name < 0 || sets < 0) return null;
  return {
    name,
    sets,
    reps: find(/^次數$/),
    target: find(/^目標\s*rpe$/i),
    load: find(/^建議重量/),
    actual: find(/^實際重量/),
    note: find(/備註/),
    lastLoad: find(/^末組重量/),
    lastRpe: find(/^末組\s*rpe$/i),
    lastTarget: find(/^末組目標/),
  };
}

export function parseRbProgram(rows: string[][]): RbProgram {
  const title = (rows[0]?.[0] ?? "").trim();
  const sessions: RbSession[] = [];
  let weekNo = 0;
  let current: RbSession | null = null;
  let cols: Columns | null = null;

  for (const [rowIndex, raw] of rows.entries()) {
    const row = raw.map((c) => (c ?? "").trim());
    const first = row.find(Boolean) ?? "";
    const week = first.match(/^WEEK\s*(\d+)/i);
    if (week && row.filter(Boolean).length === 1) {
      weekNo = Number(week[1]);
      continue;
    }
    const day = first.match(/^DAY\s*(\d+)\s*(.*)$/i);
    if (day && row.filter(Boolean).length === 1) {
      current = { weekNo, dayNo: Number(day[1]), title: day[2].trim(), exercises: [], done: false };
      sessions.push(current);
      continue;
    }
    const header = headerColumns(row);
    if (header) {
      cols = header;
      continue;
    }
    if (!current || !cols) continue;
    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    const name = cell(cols.name);
    if (!name) continue;

    const setsText = cell(cols.sets);
    const setNums = (setsText.match(/\d+/g) ?? []).map(Number);
    const setsMin = setNums[0] ?? 1;
    const setsMax = setNums[1] ?? setsMin;
    const repsText = cell(cols.reps);
    const reps = /^\d+$/.test(repsText) ? Number(repsText) : null;
    const range = parseRange(cell(cols.load));
    const actualText = cell(cols.actual);
    const exercise: RbExercise = {
      name,
      setsMin,
      setsMax,
      reps,
      repsText,
      target: parseTarget(cell(cols.target)),
      loadMinKg: range?.[0] ?? null,
      loadMaxKg: range?.[1] ?? null,
      actualText,
      actualSets: parseActual(actualText, setsMin),
      note: cell(cols.note),
      lastLoadKg: num(cell(cols.lastLoad)),
      lastRpe: parseRbRpe(cell(cols.lastRpe)),
      lastTargetRpe: parseRbRpe(cell(cols.lastTarget)),
      cells: {
        row: rowIndex + 1,
        actualCol: cols.actual,
        // 只有原本就有「末組目標 RPE」的列（主項）才寫回末組重量／RPE
        lastLoadCol: cell(cols.lastTarget) ? cols.lastLoad : -1,
        lastRpeCol: cell(cols.lastTarget) ? cols.lastRpe : -1,
      },
    };
    current.exercises.push(exercise);
    if (actualText) current.done = true;
  }
  return { title, sessions: sessions.filter((s) => s.exercises.length > 0) };
}

/** 下一堂要練的課：第一個還沒填實際重量的。 */
export function nextSession(program: RbProgram): RbSession | null {
  return program.sessions.find((s) => !s.done) ?? null;
}
