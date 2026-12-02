/**
 * 課表「標準格式」。所有學員的「本週」都整理成同一種版面：
 *
 *   WEEK 6
 *   DAY 1　深蹲量組
 *   日期 | 動作 | 組數 | 次數 | 目標RPE | 建議重量(kg) | 實際重量(kg) | 備註
 *   ...
 *
 * 解析器仍然讀得懂舊版面（W1＋日編號、欄名不同），這裡負責：
 * 1. 檢查某一份「本週」是不是標準格式，並說明哪裡要改（給教練看）；
 * 2. 把任何版面解析出來的課表，轉成標準格式的列／CSV（教練貼回試算表即可統一）；
 * 3. 提供空白範本。
 * 純函式，不碰資料庫與 Google。
 */
import { parseWeekSchedule, type WeekExercise, type WeekParseResult, type WeekSession } from "@/lib/imports/week-tab-parser";

export const CANONICAL_HEADER = ["日期", "動作", "組數", "次數", "目標RPE", "建議重量(kg)", "實際重量(kg)", "備註"] as const;

/** 標準格式必備的欄位（以欄名開頭比對）。「日期」是選填，不列入。 */
const REQUIRED_COLUMNS: { label: string; test: RegExp }[] = [
  { label: "動作", test: /^動作$/ },
  { label: "組數", test: /^組數$/ },
  { label: "次數", test: /^次數/ },
  { label: "目標RPE", test: /^目標\s*rpe$/i },
  { label: "建議重量(kg)", test: /^建議重量/ },
  { label: "實際重量(kg)", test: /^實際重量/ },
  { label: "備註", test: /備註/ },
];

export interface ScheduleFormatReport {
  /** 偵測到的版面 */
  layout: WeekParseResult["layout"];
  /** 版面、欄名、WEEK 標記都符合標準，且沒有被略過的列 */
  canonical: boolean;
  /** 需要整理的地方，空陣列代表沒有問題 */
  issues: string[];
  sessions: number;
  exercises: number;
  checkedAt: string;
}

function cellText(value: unknown): string {
  return value == null ? "" : String(value).replace(/\s+/g, " ").trim();
}

function firstCell(row: string[]): string {
  return cellText(row.find((cell) => cellText(cell)));
}

/** 檢查一份「本週」分頁是不是標準格式。 */
export function assessScheduleFormat(
  rows: string[][],
  parsed: WeekParseResult = parseWeekSchedule(rows),
  now: Date = new Date(),
): ScheduleFormatReport {
  const issues: string[] = [];
  const exercises = parsed.sessions.reduce((sum, session) => sum + session.exercises.length, 0);
  const base = { layout: parsed.layout, sessions: parsed.sessions.length, exercises, checkedAt: now.toISOString() };

  if (parsed.layout === "empty") {
    return { ...base, canonical: false, issues: ["「本週」沒有課表，找不到 WEEK／DAY 標記或「組數」表頭。"] };
  }
  if (parsed.layout === "compact") {
    issues.push("版面是舊的「W1＋日編號」寫法，請改成 WEEK n ／ DAY n 分段（可用「轉成標準格式」下載）。");
  }

  const grid = rows.map((row) => row.map(cellText));
  if (!grid.some((row) => /^WEEK\s*\d+/i.test(firstCell(row)))) issues.push("缺少 WEEK 標記（例如「WEEK 6」）。");
  const headers = grid.filter((row) => row.some((cell) => cell === "組數"));
  if (headers.length > 0) {
    const missing = new Set<string>();
    headers.forEach((header) => {
      for (const column of REQUIRED_COLUMNS) {
        if (!header.some((cell) => column.test.test(cell))) missing.add(column.label);
      }
    });
    if (missing.size > 0) issues.push(`表頭缺少或名稱不同：${[...missing].join("、")}。`);
  }
  const skipped = parsed.notes.filter((note) => note.includes("略過"));
  if (skipped.length > 0) issues.push(`有 ${skipped.length} 列無法解析被略過（${skipped[0]}）。`);

  return { ...base, canonical: issues.length === 0, issues };
}

/** 自動產生的提示（解析器加的），轉回標準格式時不要重複寫進備註。 */
const AUTO_CUE = /^(每組 |3MRS$|次數備註：|組數空白|頂組 ×|同重量重複頂組)/;

function setsCell(exercise: WeekExercise): string {
  if (exercise.scheme === "3mrs") return "3MRS";
  return exercise.setsMax > exercise.setsMin ? `${exercise.setsMin}-${exercise.setsMax}` : String(exercise.setsMin);
}

function loadCell(exercise: WeekExercise): string {
  const { loadMinKg: min, loadMaxKg: max } = exercise;
  if (min == null || max == null) return "";
  return min === max ? String(min) : `${min}-${max}`;
}

/** 去掉解析器自動加的提示，只留教練自己寫的備註。 */
export function stripAutoCue(cue: string): string {
  return cue
    .split("；")
    .map((part) => part.trim())
    .filter((part) => part && !AUTO_CUE.test(part))
    .join("；");
}

function noteCell(exercise: WeekExercise): string {
  return stripAutoCue(exercise.cue);
}

function exerciseRow(exercise: WeekExercise): string[] {
  return [
    "",
    exercise.name,
    setsCell(exercise),
    exercise.repsText || (exercise.reps != null ? String(exercise.reps) : ""),
    exercise.targetRpe != null ? String(exercise.targetRpe) : "",
    loadCell(exercise),
    exercise.actualText,
    noteCell(exercise),
  ];
}

/** 把解析後的課表輸出成標準格式的列。 */
export function toCanonicalRows(sessions: WeekSession[]): string[][] {
  const rows: string[][] = [];
  let weekNo: number | null = null;
  for (const session of sessions) {
    if (session.weekNo !== weekNo) {
      if (weekNo !== null) rows.push([]);
      weekNo = session.weekNo;
      rows.push([`WEEK ${session.weekNo}`]);
    }
    rows.push([`DAY ${session.dayNo}${session.title ? `　${session.title}` : ""}`]);
    rows.push([...CANONICAL_HEADER]);
    for (const exercise of session.exercises) rows.push(exerciseRow(exercise));
    rows.push([]);
  }
  return rows;
}

/** 空白範本：一週三堂，示範每一欄怎麼填。 */
export function canonicalTemplateRows(): string[][] {
  const day = (no: number, title: string, body: string[][]) => [[`DAY ${no}　${title}`], [...CANONICAL_HEADER], ...body, []];
  return [
    ["WEEK 1"],
    ...day(1, "深蹲", [
      ["", "低槓深蹲", "4", "5", "7", "180-190", "", "頂組後降重"],
      ["", "腿推", "3", "10", "7", "", "", ""],
    ]),
    ...day(2, "臥推", [
      ["", "賽推", "3", "5", "8", "100-110", "", ""],
      ["", "負重平板撐", "3", "40秒", "7", "", "", "計時動作次數欄直接寫秒數"],
    ]),
    ...day(3, "硬舉", [["", "相撲硬舉", "3", "3", "8", "200", "", ""]]),
  ];
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function rowsToCsv(rows: string[][]): string {
  const width = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) => Array.from({ length: width }, (_, index) => csvCell(row[index] ?? "")).join(",")).join("\n");
}

export function canonicalTemplateCsv(): string {
  return rowsToCsv(canonicalTemplateRows());
}

/** 任何版面的「本週」→ 標準格式 CSV。 */
export function toCanonicalCsv(rows: string[][]): string {
  const parsed = parseWeekSchedule(rows);
  return rowsToCsv(toCanonicalRows(parsed.sessions));
}
