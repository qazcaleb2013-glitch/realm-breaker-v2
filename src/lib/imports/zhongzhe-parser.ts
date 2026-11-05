/**
 * 仲哲試算表解析。版面比冠霖多幾種：
 * 1) 經典課表列（動作／組數／次數／重量｜建議重量／RPE）— 沿用 parseTab 並放寬表頭
 * 2) 橋接週期 WEEK/DAY + 建議／實際重量
 * 3) 基礎力量穩態 Day／類別／動作名稱／組數 x 次數
 */
import {
  parseCsv,
  parseLoadTokens,
  parseRpe,
  type ParsedExercise,
  type ParsedSession,
  type ParsedSet,
  mainLiftForName as baseMainLift,
  type MainLiftKey,
} from "./sheet-log-parser";

export type { ParsedSession, ParsedExercise, ParsedSet };
export { parseCsv };

const EXTRA_MAIN: Record<MainLiftKey, string[]> = {
  squat: ["低背槓深蹲", "高槓深蹲", "安全槓深蹲", "競賽深蹲"],
  bench: ["競賽臥推", "中距臥推", "中握距臥推"],
  deadlift: ["赤字傳統硬舉", "赤字硬舉", "暫停相撲硬舉", "暫停硬舉"],
};

export function mainLiftForName(name: string): MainLiftKey | null {
  const base = baseMainLift(name);
  if (base) return base;
  const n = name.trim();
  for (const k of Object.keys(EXTRA_MAIN) as MainLiftKey[]) {
    if (EXTRA_MAIN[k].includes(n)) return k;
  }
  // 寬鬆：含「深蹲」且非單腿／箱／後腳 → squat；含賽推／臥推主項
  if (/深蹲|背蹲/.test(n) && !/單腿|箱|後腳|保加利亞|殭屍|西班牙|登階/.test(n)) return "squat";
  if (/^賽推$|競賽臥推|槓鈴臥推|^臥推$/.test(n)) return "bench";
  if (/硬舉/.test(n) && !/RDL|直腿|單腿|羅馬/.test(n)) return "deadlift";
  return null;
}

function round25(v: number) {
  return Math.round(v / 2.5) * 2.5;
}

function expandSets(
  setsRaw: string,
  repsRaw: string,
  loadRaw: string,
  rpeRaw: string,
  notes: string[],
): { sets: ParsedSet[]; scheme: "standard" | "3mrs" } {
  const scheme: "standard" | "3mrs" = /mrs/i.test(setsRaw) ? "3mrs" : "standard";
  if (/分鐘|min|秒|m$|趟|最大/i.test(repsRaw) || !repsRaw) {
    notes.push(`次數「${repsRaw || "空白"}」略過`);
    return { sets: [], scheme };
  }
  const repsMatch = repsRaw.match(/^(\d+)/);
  if (!repsMatch) {
    notes.push(`次數「${repsRaw}」無法解析`);
    return { sets: [], scheme };
  }
  const reps = Number(repsMatch[1]);
  if (repsRaw !== repsMatch[1] && !/^\d+[-~]\d+$/.test(repsRaw)) notes.push(`次數備註：${repsRaw}`);
  const rpe = parseRpe(rpeRaw.replace(/不超過/g, ""));
  // 使用重量優先；×／下線 等視為無重量
  const cleaned = loadRaw.replace(/[×xX]|下線.*|自重|依RPE|重$|中重|中$|輕$|負重$/g, "").trim();
  const tokens = parseLoadTokens(cleaned.replace(/~/g, "-").replace(/kg/gi, ""));
  if (loadRaw && !tokens.length && !/自重|依RPE|×/.test(loadRaw)) notes.push(`重量「${loadRaw}」無法解析`);
  if (tokens.some((t) => t.kind === "kg" && t.range)) notes.push(`重量區間 ${loadRaw} 取中`);

  const loads: (number | null)[] = [];
  let prev: number | null = null;
  for (const t of tokens) {
    for (let i = 0; i < t.count; i += 1) {
      if (t.kind === "kg") {
        loads.push(t.kg);
        prev = t.kg;
      } else {
        const v: number | null = prev !== null ? round25(prev * t.pct) : null;
        loads.push(v);
        if (v !== null) prev = v;
      }
    }
  }
  const setsNum = Number(setsRaw.match(/^(\d+)/)?.[1] ?? 0);
  const n = Math.max(setsNum || 0, loads.length, loads.length ? 1 : setsNum || 0);
  if (!n) return { sets: [], scheme };
  const sets: ParsedSet[] = [];
  for (let i = 0; i < Math.max(n, 1); i += 1) {
    const loadKg = loads.length ? (loads[i] ?? loads[loads.length - 1]) : null;
    sets.push({ loadKg, reps, rpe });
  }
  return { sets, scheme };
}

/** 經典列：放寬表頭，開練組併入下一動作。 */
export function parseClassicTab(tab: string, rows: string[][]): ParsedSession[] {
  return parseClassicFlexible(tab, rows);
}

function headerCols(row: string[]): {
  exercise: number;
  sets: number;
  reps: number;
  load: number;
  rpe: number;
  note: number;
  useLoad: number;
} | null {
  const flat = row.map((c) => c.replace(/\n/g, " ").trim());
  const sets = flat.findIndex((c) => c === "組數");
  if (sets < 0) return null;
  const find = (re: RegExp) => flat.findIndex((c) => re.test(c));
  const ex = find(/^動作$|^動作名稱$/);
  const useLoad = find(/^使用重量$|^實際重量/);
  let load = find(/^建議重量|^重量$|強度\/重量/);
  if (load < 0) load = find(/重量/);
  return {
    exercise: ex >= 0 ? ex : Math.max(0, sets - 1),
    sets,
    reps: find(/^次數$|組數 x 次數/),
    load,
    rpe: find(/^rpe$|^目標\s*rpe/i),
    note: find(/^備註|身體狀態/),
    useLoad,
  };
}

type PendingSets = { sets: ParsedSet[]; scheme: "standard" | "3mrs"; notes: string[]; raw: string };

function parseClassicFlexible(tab: string, rows: string[][]): ParsedSession[] {
  const sessions: ParsedSession[] = [];
  let cols: ReturnType<typeof headerCols> = null;
  let weekIndex = -1;
  let weekLabel = "";
  let current: ParsedSession | null = null;
  let lastExercise: ParsedExercise | null = null;
  let pending: PendingSets | null = null;

  const close = () => {
    if (current && current.exercises.some((e) => e.sets.length)) {
      current.exercises = current.exercises.filter((e) => e.sets.length);
      sessions.push(current);
    }
    current = null;
    lastExercise = null;
    pending = null;
  };

  for (const rawRow of rows) {
    const row = rawRow.map((c) => c.replace(/\n/g, " ").trim());
    const header = headerCols(row);
    if (header && (row.includes("動作") || row.includes("動作名稱"))) {
      close();
      cols = header;
      weekIndex += 1;
      weekLabel = row.slice(0, header.exercise).find(Boolean) ?? `段 ${weekIndex + 1}`;
      continue;
    }
    // WEEK 標記（經典分頁裡的 W1 當表頭左側）
    if (!cols) {
      const w = row.find((c) => /^W\d+$/i.test(c));
      if (w && row.some((c) => c === "組數")) {
        close();
        cols = headerCols(row);
        weekIndex += 1;
        weekLabel = w;
      }
      continue;
    }
    if (row.every((c) => !c)) {
      // 空白列一律切堂（仲哲各分頁以空列分隔課次）
      close();
      continue;
    }

    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    const label = row.slice(0, cols.exercise).find((c) => c && !/^W\d+$/i.test(c)) ?? "";
    const weekTag = row.slice(0, cols.exercise).find((c) => /^W\d+$/i.test(c));
    if (weekTag && weekTag !== weekLabel) {
      weekLabel = weekTag;
      weekIndex += 1;
    }
    const name = cell(cols.exercise);
    const setsRaw = cell(cols.sets);
    const repsRaw = cell(cols.reps);
    const loadRaw =
      cols.useLoad >= 0 && cell(cols.useLoad) ? cell(cols.useLoad) : cell(cols.load);
    const rpeRaw = cell(cols.rpe);
    const note = cell(cols.note);

    if (label && current && current.exercises.length && current.dayLabel && label !== current.dayLabel) {
      close();
      // re-open after day change — cols still valid
    }
    if (!current) {
      current = { tab, weekIndex, weekLabel, dayLabel: label, exercises: [] };
    } else if (label && !current.dayLabel) current.dayLabel = label;

    if (!name && !setsRaw && !repsRaw) continue;

    const notes: string[] = [];
    if (note) notes.push(note);
    const { sets, scheme } = expandSets(setsRaw, repsRaw, loadRaw, rpeRaw, notes);

    if (!name) {
      if (lastExercise && sets.length) {
        lastExercise.sets.push(...sets);
        lastExercise.notes.push(...notes);
      } else if (sets.length) {
        const merged: ParsedSet[] = pending ? pending.sets.slice() : [];
        merged.push(...sets);
        pending = {
          sets: merged,
          scheme,
          notes,
          raw: row.join(","),
        };
      }
      continue;
    }

    const ex: ParsedExercise = {
      exercise: name,
      raw: row.join(","),
      sets: [],
      scheme,
      notes,
    };
    if (pending) {
      ex.sets.push(...pending.sets);
      ex.notes.push(...pending.notes, "含前方開練組");
      if (pending.scheme === "3mrs") ex.scheme = "3mrs";
      pending = null;
    }
    ex.sets.push(...sets);
    current.exercises.push(ex);
    lastExercise = ex;
  }
  close();
  return sessions;
}

/** 橋接週期：WEEK N / DAY N。 */
export function parseBridgeTab(tab: string, text: string): ParsedSession[] {
  const rows = parseCsv(text);
  const sessions: ParsedSession[] = [];
  let weekIndex = -1;
  let weekLabel = "";
  let dayLabel = "";
  let cols: ReturnType<typeof headerCols> = null;
  let current: ParsedSession | null = null;

  const close = () => {
    if (current && current.exercises.some((e) => e.sets.length)) {
      current.exercises = current.exercises.filter((e) => e.sets.length);
      sessions.push(current);
    }
    current = null;
  };

  for (const raw of rows) {
    const row = raw.map((c) => c.replace(/\n/g, " ").trim());
    const joined = row.join(" ");
    const wm = joined.match(/WEEK\s*(\d+)/i);
    if (wm && row.filter(Boolean).length <= 2) {
      close();
      weekIndex = Number(wm[1]) - 1;
      weekLabel = `W${wm[1]}`;
      cols = null;
      continue;
    }
    const dm = joined.match(/DAY\s*(\d+)/i);
    if (dm && row.filter(Boolean).length <= 2) {
      close();
      dayLabel = `D${dm[1]}`;
      cols = null;
      continue;
    }
    const header = headerCols(row);
    if (header && row.some((c) => /動作/.test(c))) {
      cols = header;
      continue;
    }
    if (!cols || weekIndex < 0) continue;
    if (row.every((c) => !c)) continue;

    const cell = (i: number) => (i >= 0 ? row[i] ?? "" : "");
    const name = cell(cols.exercise);
    if (!name) continue;
    // 跳過設定區雜訊
    if (/極限|起始|圖例|主項/.test(name) && !/臥推|硬舉|RDL|肩推|蹲/.test(name)) continue;

    if (!current) {
      current = { tab, weekIndex, weekLabel, dayLabel, exercises: [] };
    }
    const notes: string[] = [];
    const note = cell(cols.note);
    if (note) notes.push(note);
    const suggested = cell(cols.load);
    const actual = cols.useLoad >= 0 ? cell(cols.useLoad) : "";
    const preferred = actual || suggested;

    const { sets, scheme } = expandSets(cell(cols.sets), cell(cols.reps), preferred, cell(cols.rpe), notes);
    if (!sets.length && !/自重|依RPE/.test(preferred)) {
      // still keep bodyweight / RPE-only as 0-load working sets when sets+reps parse
    }
    if (!sets.length) continue;
    current.exercises.push({
      exercise: name,
      raw: row.join(","),
      sets,
      scheme,
      notes,
    });
  }
  close();
  return sessions;
}

/** 基礎力量穩態：Day,類別,動作名稱,強度/重量,組數 x 次數,RPE */
export function parseDayCategoryTab(tab: string, text: string): ParsedSession[] {
  const rows = parseCsv(text);
  const sessions: ParsedSession[] = [];
  let weekIndex = -1;
  let weekLabel = "";
  let current: ParsedSession | null = null;

  const close = () => {
    if (current && current.exercises.some((e) => e.sets.length)) {
      current.exercises = current.exercises.filter((e) => e.sets.length);
      sessions.push(current);
    }
    current = null;
  };

  let inTable = false;
  for (const raw of rows) {
    const row = raw.map((c) => c.replace(/\n/g, " ").trim());
    const line = row.join(" ");
    const weekMark = line.match(/\[?\s*WEEK\s*(\d+)\s*\]?/i) || row.find((c) => /^W\d+$/i.test(c));
    if (typeof weekMark === "string" && /^W\d+$/i.test(weekMark)) {
      close();
      weekIndex += 1;
      weekLabel = weekMark.toUpperCase();
      inTable = false;
      continue;
    }
    if (weekMark && typeof weekMark !== "string") {
      close();
      weekIndex = Number(weekMark[1]) - 1;
      weekLabel = `W${weekMark[1]}`;
      inTable = false;
      continue;
    }
    if (row[0] === "Day" || (row.includes("動作名稱") && row.includes("RPE"))) {
      inTable = true;
      if (weekIndex < 0) {
        weekIndex = 0;
        weekLabel = "W1";
      }
      continue;
    }
    // 經典子區塊混在同一分頁（W1,動作,組數…）
    if (row.includes("組數") && row.includes("動作") && !row.includes("動作名稱")) {
      close();
      // hand off: return classic parse of remaining — handled by caller merging
      inTable = false;
      continue;
    }
    if (!inTable) continue;
    if (row.every((c) => !c)) continue;

    const dayCell = row[0];
    const name = row[2] || row[1];
    // columns: Day, 類別, 動作名稱, 強度/重量, 組數 x 次數, RPE, 備註
    // sometimes 類別 empty: Day, , 動作, load, scheme, rpe
    let exercise = "";
    let loadRaw = "";
    let schemeRaw = "";
    let rpeRaw = "";
    let note = "";
    let dayLabel = "";

    if (row.includes("動作名稱") || row[0] === "Day") continue;

    if (/^\d+$/.test(dayCell)) {
      dayLabel = dayCell;
      if (row[2]) {
        exercise = row[2];
        loadRaw = row[3] ?? "";
        schemeRaw = row[4] ?? "";
        rpeRaw = row[5] ?? "";
        note = row[6] ?? "";
      } else {
        exercise = row[1] ?? "";
        loadRaw = row[2] ?? "";
        schemeRaw = row[3] ?? "";
        rpeRaw = row[4] ?? "";
        note = row[5] ?? "";
      }
    } else if (!dayCell && (row[2] || row[1])) {
      // continuation
      if (row[2] && row[1] && /Main|Assist|Pull|Push|Iso/i.test(row[1])) {
        exercise = row[2];
        loadRaw = row[3] ?? "";
        schemeRaw = row[4] ?? "";
        rpeRaw = row[5] ?? "";
        note = row[6] ?? "";
      } else if (row[1] && !/Main|Assist|Pull|Push|Iso/i.test(row[1])) {
        exercise = row[1];
        loadRaw = row[2] ?? "";
        schemeRaw = row[3] ?? "";
        rpeRaw = row[4] ?? "";
        note = row[5] ?? "";
      } else {
        exercise = row[2] ?? row[1];
        loadRaw = row[3] ?? "";
        schemeRaw = row[4] ?? "";
        rpeRaw = row[5] ?? "";
        note = row[6] ?? "";
      }
    } else continue;

    if (!exercise || /類別|動作名稱/.test(exercise)) continue;

    if (dayLabel && current && current.dayLabel && dayLabel !== current.dayLabel) close();
    if (!current) {
      current = {
        tab,
        weekIndex: Math.max(0, weekIndex),
        weekLabel: weekLabel || `段 ${Math.max(0, weekIndex) + 1}`,
        dayLabel: dayLabel || "",
        exercises: [],
      };
    } else if (dayLabel && !current.dayLabel) current.dayLabel = dayLabel;

    const notes: string[] = [];
    if (note) notes.push(note);
    // 解析 組數 x 次數： "3組 x 8下" / "3*5" / "5組3次" / "總目標: 30下"
    let setsNum = 0;
    let reps = 0;
    const m1 = schemeRaw.match(/(\d+)\s*組\s*[x×*]\s*(\d+)/i);
    const m2 = schemeRaw.match(/(\d+)\s*\*\s*(\d+)/);
    const m3 = schemeRaw.match(/(\d+)\s*組\s*(\d+)\s*次/);
    const m4 = schemeRaw.match(/總目標:\s*(\d+)/);
    if (m1) {
      setsNum = Number(m1[1]);
      reps = Number(m1[2]);
    } else if (m2) {
      setsNum = Number(m2[1]);
      reps = Number(m2[2]);
    } else if (m3) {
      setsNum = Number(m3[1]);
      reps = Number(m3[2]);
    } else if (m4) {
      reps = 5;
      setsNum = Math.max(1, Math.round(Number(m4[1]) / reps));
      notes.push(`容量總目標 ${m4[1]} 下 → 估 ${setsNum}×${reps}`);
    } else if (/Max/i.test(schemeRaw)) {
      setsNum = Number(schemeRaw.match(/(\d+)/)?.[1] ?? 3);
      reps = 8;
      notes.push("Max reps 以 8 計");
    } else {
      notes.push(`組次「${schemeRaw}」無法解析`);
      continue;
    }

    const loadClean = loadRaw.replace(/kg/gi, "").trim();
    const { sets, scheme } = expandSets(String(setsNum), String(reps), loadClean, rpeRaw, notes);
    if (!sets.length) continue;
    current.exercises.push({
      exercise,
      raw: row.join(","),
      sets,
      scheme,
      notes,
    });
  }
  close();
  return sessions;
}

export function inferVolumeMode(ex: ParsedExercise): "anchored" | "capacity" {
  if (ex.scheme === "3mrs") return "anchored";
  if (ex.notes.some((n) => /容量|總目標|加組|3\+/.test(n))) return "capacity";
  if (ex.sets.length >= 5) return "capacity";
  return "anchored";
}

export function parseZhongzheTab(
  tab: string,
  text: string,
): { sessions: ParsedSession[]; format: string } {
  if (tab === "橋接週期") {
    return { sessions: parseBridgeTab(tab, text), format: "bridge" };
  }
  if (tab === "基礎力量穩態") {
    // 混有 Day/類別 與經典 W1 區塊
    const daySessions = parseDayCategoryTab(tab, text);
    const classic = parseClassicFlexible(tab, parseCsv(text));
    // classic 可能重複解析到 Day 表；過濾掉已在 daySessions 的粗重疊：只保留經典區塊（有 低槓深蹲 建議重量風格）
    const classicOnly = classic.filter(
      (s) =>
        s.exercises.some((e) => /低槓|相撲|賽推|Spoto|暫停/.test(e.exercise)) &&
        !s.exercises.some((e) => /競賽臥推|Larsen|FacePull|320節奏/.test(e.exercise)),
    );
    // renumber weekIndex for classic append
    const baseWeek = daySessions.length ? Math.max(...daySessions.map((s) => s.weekIndex)) + 1 : 0;
    const shifted = classicOnly.map((s) => ({
      ...s,
      weekIndex: baseWeek + s.weekIndex,
      weekLabel: s.weekLabel || `經典 ${s.weekIndex + 1}`,
    }));
    return { sessions: [...daySessions, ...shifted], format: "day+classic" };
  }
  return { sessions: parseClassicFlexible(tab, parseCsv(text)), format: "classic" };
}
