/**
 * 舊試算表課表解析（冠霖）。純函式、best-effort：
 * - 以含「組數」的列為表頭，依表頭找 動作／組數／次數／重量／RPE／備註 欄位（各分頁欄序不同）。
 * - 每個表頭列開新的一「週」；空白列、或動作欄左側出現日標籤（1、2、Day1…）開新的一堂。
 * - 動作欄空白的續行沿用上一個動作。
 * 詳細規則見 README「冠霖舊課表匯入」。
 */

export interface ParsedSet {
  loadKg: number | null;
  reps: number;
  rpe: number | null;
}

export interface ParsedExercise {
  exercise: string;
  /** 原始儲存格，方便追查 */
  raw: string;
  sets: ParsedSet[];
  scheme: "standard" | "3mrs";
  notes: string[];
}

export interface ParsedSession {
  tab: string;
  weekIndex: number; // 分頁內第幾個表頭（0 起）
  weekLabel: string;
  dayLabel: string;
  exercises: ParsedExercise[];
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((v) => v.trim()));
}

function round25(v: number) {
  return Math.round(v / 2.5) * 2.5;
}

/** "Rpe6"→6、"5-6"→5.5、"6+"→6.5、"6-"→5.5、"7-7.5"→7.5（取中再取 0.5）。超出 1–10 視為無。 */
export function parseRpe(raw: string): number | null {
  const s = raw.replace(/rpe|目標|[<≤]/gi, "").trim();
  if (!s) return null;
  let m = s.match(/^(\d+(?:\.\d+)?)\s*[-~]\s*(\d+(?:\.\d+)?)$/);
  let v: number | null = null;
  if (m) v = (Number(m[1]) + Number(m[2])) / 2;
  else if ((m = s.match(/^(\d+(?:\.\d+)?)\s*([+-])?$/))) {
    v = Number(m[1]) + (m[2] === "+" ? 0.5 : m[2] === "-" ? -0.5 : 0);
  }
  if (v === null || v < 1 || v > 10) return null;
  return Math.round(v * 2) / 2;
}

export type LoadToken =
  | { kind: "kg"; kg: number; count: number; range: boolean }
  | { kind: "pct"; pct: number; count: number };

/**
 * 重量字串 → 每組重量。
 * "150 145 145"：一組一個；"100 90*3"：90 做 3 組；"180-190"：處方區間取中；
 * "*0.85"：同動作上一個重量 × 85%（"*.08" 視為打錯的 0.8）；"負重""遞增組"等文字 → 無法解析。
 */
export function parseLoadTokens(raw: string): LoadToken[] {
  const out: LoadToken[] = [];
  for (const tok of raw.split(/\s+/).filter(Boolean)) {
    let m = tok.match(/^\*\s*(\d*\.?\d+)$/);
    if (m) {
      let pct = Number(m[1]);
      if (pct > 0 && pct < 0.3) pct *= 10; // *.08 → 0.8
      if (pct > 0 && pct < 1) out.push({ kind: "pct", pct, count: 1 });
      continue;
    }
    m = tok.match(/^(\d+(?:\.\d+)?)(?:\s*[-~]\s*(\d+(?:\.\d+)?))?(?:\*(\d+))?$/);
    if (m) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      out.push({ kind: "kg", kg: (a + b) / 2, count: m[3] ? Number(m[3]) : 1, range: !!m[2] && a !== b });
    }
  }
  return out;
}

interface Columns {
  exercise: number;
  sets: number;
  reps: number;
  load: number;
  rpe: number;
  note: number;
}

function headerColumns(row: string[]): Columns | null {
  const sets = row.findIndex((c) => c === "組數");
  if (sets < 0) return null;
  const find = (re: RegExp) => row.findIndex((c) => re.test(c));
  const ex = find(/^動作$/);
  return {
    exercise: ex >= 0 ? ex : sets - 1,
    sets,
    reps: find(/^次數$/),
    load: find(/重量/),
    rpe: find(/^rpe$/i),
    note: find(/^備註$/),
  };
}

const SKIP_REPS = /分鐘|min|amrap/i;

export function parseTab(tab: string, rows: string[][]): ParsedSession[] {
  const sessions: ParsedSession[] = [];
  let cols: Columns | null = null;
  let weekIndex = -1;
  let weekLabel = "";
  let current: ParsedSession | null = null;
  let lastExercise: ParsedExercise | null = null;

  const close = () => {
    if (current && current.exercises.some((e) => e.sets.length)) {
      current.exercises = current.exercises.filter((e) => e.sets.length);
      sessions.push(current);
    }
    current = null;
    lastExercise = null;
  };

  for (const row of rows) {
    const header = headerColumns(row);
    if (header) {
      close();
      cols = header;
      weekIndex += 1;
      weekLabel = row.slice(0, header.exercise).find(Boolean) ?? `段 ${weekIndex + 1}`;
      continue;
    }
    if (!cols) continue;
    if (row.every((c) => !c)) {
      // 有日標籤的分頁：空白列只是排版，不切課
      if (!blockUsesLabels(rows, rows.indexOf(row), cols)) close();
      continue;
    }
    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    const label = row.slice(0, cols.exercise).find(Boolean) ?? "";
    const name = cell(cols.exercise);
    const setsRaw = cell(cols.sets);
    const repsRaw = cell(cols.reps);
    // 日標籤（1、2、Day1…）＝新的一堂
    if (label && current && current.exercises.length && current.dayLabel && label !== current.dayLabel) close();
    if (!current) {
      current = { tab, weekIndex, weekLabel, dayLabel: label, exercises: [] };
    } else if (label && !current.dayLabel) current.dayLabel = label;
    if (!name && !setsRaw && !repsRaw) continue; // 只有標籤
    if (!name && !lastExercise) continue;

    let ex: ParsedExercise;
    if (name) {
      ex = { exercise: name, raw: row.join(","), sets: [], scheme: "standard", notes: [] };
      current.exercises.push(ex);
      lastExercise = ex;
    } else ex = lastExercise!;

    if (!setsRaw && !repsRaw) {
      ex.notes.push("未填組數／次數（只有處方名稱）");
      continue;
    }
    if (/mrs/i.test(setsRaw)) ex.scheme = "3mrs";
    const repsMatch = repsRaw.match(/^(\d+)/);
    if (!repsMatch || SKIP_REPS.test(repsRaw)) {
      ex.notes.push(`次數「${repsRaw || "空白"}」無法當作次數，略過`);
      continue;
    }
    const reps = Number(repsMatch[1]);
    if (repsRaw !== repsMatch[1]) ex.notes.push(`次數備註：${repsRaw}`);
    const rpe = parseRpe(cell(cols.rpe));
    const loadRaw = cell(cols.load);
    const tokens = parseLoadTokens(loadRaw);
    if (loadRaw && !tokens.length) ex.notes.push(`重量「${loadRaw}」無法解析`);
    if (tokens.some((t) => t.kind === "kg" && t.range)) ex.notes.push(`重量區間 ${loadRaw} 取中`);
    const note = cell(cols.note);
    if (note) ex.notes.push(note);

    // 展開成每組重量
    const prevLoad = [...ex.sets].reverse().find((s) => s.loadKg !== null)?.loadKg ?? null;
    const loads: (number | null)[] = [];
    for (const t of tokens) {
      for (let i = 0; i < t.count; i += 1) {
        if (t.kind === "kg") loads.push(t.kg);
        else loads.push(prevLoad !== null ? round25(prevLoad * t.pct) : null);
      }
    }
    if (tokens.some((t) => t.kind === "pct") && prevLoad === null) ex.notes.push("百分比重量找不到參考重量");
    const setsNum = Number(setsRaw.match(/^(\d+)/)?.[1] ?? 0);
    const n = Math.max(setsNum || 0, loads.length, 1);
    for (let i = 0; i < n; i += 1) {
      const loadKg = loads.length ? (loads[i] ?? loads[loads.length - 1]) : null;
      ex.sets.push({ loadKg, reps, rpe });
    }
  }
  close();
  return sessions;
}

/** 同一表頭區塊內，往前找最近的資料列是否有日標籤。 */
function blockUsesLabels(rows: string[][], index: number, cols: Columns): boolean {
  for (let i = index - 1; i >= 0; i -= 1) {
    const r = rows[i];
    if (headerColumns(r)) return false;
    if (r.every((c) => !c)) continue;
    return r.slice(0, cols.exercise).some(Boolean);
  }
  return false;
}

/**
 * 週次：一個表頭區塊通常是一週；若區塊內課表循環重複（第一堂的動作清單再次出現），
 * 依循環長度切成多週。回傳每堂的全域週序號（0 起）。
 */
export function assignWeeks(sessions: ParsedSession[]): number[] {
  const out: number[] = [];
  let week = -1;
  let i = 0;
  while (i < sessions.length) {
    const block = sessions[i].weekIndex;
    const tab = sessions[i].tab;
    let j = i;
    while (j < sessions.length && sessions[j].weekIndex === block && sessions[j].tab === tab) j += 1;
    const group = sessions.slice(i, j);
    const sig = (s: ParsedSession) => s.exercises.map((e) => e.exercise).slice(0, 3).join("|");
    let cycle = group.findIndex((s, k) => k > 0 && sig(s) === sig(group[0]));
    if (cycle <= 0) cycle = group.length;
    group.forEach((_, k) => {
      if (k % cycle === 0) week += 1;
      out.push(week);
    });
    i = j;
  }
  return out;
}

export type MainLiftKey = "squat" | "bench" | "deadlift";

/** 只認比賽／標準動作（變化式如暫停、SSB、窄距、RDL 不算）。 */
const MAIN_NAMES: Record<MainLiftKey, string[]> = {
  squat: ["深蹲", "背蹲", "低槓深蹲", "低槓蹲", "低槓背蹲", "蹲舉"],
  bench: ["臥推", "賽推", "槓鈴臥推"],
  deadlift: ["硬舉", "傳統硬舉", "相撲硬舉", "相撲"],
};

export function mainLiftForName(name: string): MainLiftKey | null {
  const n = name.trim();
  for (const k of Object.keys(MAIN_NAMES) as MainLiftKey[]) if (MAIN_NAMES[k].includes(n)) return k;
  return null;
}
