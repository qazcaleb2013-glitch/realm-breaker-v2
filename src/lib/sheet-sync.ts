/**
 * 試算表同步（伺服器端）：讀「本週」、寫回組紀錄。
 * 有 GOOGLE_SERVICE_ACCOUNT_* 才向 Google 讀取；否則請教練貼 CSV，或用 scripts/sync-week-tab.ts。
 */
import { isoWeekStart } from "@/lib/date-utils";
import { columnLetter, quotedSheetRange, readColumnFills, readSheetValues, sheetsConfigured, writeSheetCells } from "@/lib/google-sheets";
import { tierFromFill } from "@/lib/exercise-tier";
import { parseCsv } from "@/lib/imports/sheet-log-parser";
import { parseWeekSchedule, selectScheduleWeek } from "@/lib/imports/week-tab-parser";
import { todayInTaipei } from "@/lib/labels";
import { applyWeekSchedule, type ApplyWeekResult } from "@/lib/week-schedule";
import { WEEK_TAB, SHEETS_SETUP_HINT } from "@/lib/week-tab";
import { assessScheduleFormat } from "@/lib/schedule-format";
import { sheetWritesFor } from "@/lib/sheet-program";
import { updateDb, viewDb } from "@/lib/store";
import type { StudentSheetLink } from "@/lib/domain";

/** 自動同步的最短間隔 */
const AUTO_SYNC_MS = 5 * 60_000;
const CSV_LIMIT = 500_000;

export interface WeekSyncResult extends ApplyWeekResult {
  tab: typeof WEEK_TAB;
}

export interface SyncWeekOptions {
  /** 貼上的「本週」CSV。有值就不呼叫 Google。 */
  csv?: string;
  /** 第 1 天的日期（YYYY-MM-DD）。空白則用台北今天所在週的週一。 */
  weekStart?: string;
  /** 分頁裡有多週時指定要匯入的週次。 */
  weekNo?: number;
  /** 測試時固定「今天」。正式 API 不接受這個欄位。 */
  today?: string;
}

export interface SyncAllItem extends Partial<WeekSyncResult> {
  studentId: string;
  name: string;
  error?: string;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "同步失敗";
}

export function resolveWeekStart(today: string, weekStart?: string): string {
  if (!weekStart) return isoWeekStart(today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) throw new Error("週起始日格式應為 YYYY-MM-DD");
  const [year, month, day] = weekStart.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error("週起始日不是有效日期");
  }
  return weekStart;
}

async function remember(
  studentId: string,
  spreadsheetId: string,
  patch: Partial<Pick<StudentSheetLink, "lastSyncedAt" | "lastError">>,
) {
  await updateDb((db) => {
    const student = db.students.find((item) => item.id === studentId);
    if (!student) return;
    const current = student.sheet;
    student.sheet = {
      spreadsheetId: current?.spreadsheetId || spreadsheetId,
      tab: WEEK_TAB,
      lastSyncedAt: patch.lastSyncedAt === undefined ? current?.lastSyncedAt ?? null : patch.lastSyncedAt,
      lastError: patch.lastError === undefined ? current?.lastError ?? null : patch.lastError,
      ...(current?.format ? { format: current.format } : {}),
    };
  });
}

/** 從「本週」讀課表並更新這位學員的本週 TrainingDay。失敗時記下錯誤並丟出。 */
export async function syncStudentFromSheet(studentId: string, options: SyncWeekOptions = {}): Promise<WeekSyncResult> {
  const today = options.today ?? todayInTaipei();
  const weekStart = resolveWeekStart(today, options.weekStart);
  if (options.weekNo != null && (!Number.isInteger(options.weekNo) || options.weekNo < 1 || options.weekNo > 52)) {
    throw new Error("週次請填 1 到 52 的整數");
  }
  const csv = options.csv?.replace(/^\uFEFF/, "");
  if (csv != null && csv.length > CSV_LIMIT) throw new Error("CSV 太大（超過 500KB）");

  const link = await viewDb((db) => {
    const student = db.students.find((item) => item.id === studentId);
    if (!student) return null;
    const spreadsheetId = student.sheet?.spreadsheetId?.trim() || student.spreadsheetId?.trim() || "";
    return spreadsheetId ? { spreadsheetId } : null;
  });
  if (!link) throw new Error("這位學員沒有連結試算表");

  let rows: string[][];
  try {
    if (csv != null && csv.trim()) rows = parseCsv(csv);
    else if (!sheetsConfigured()) throw new Error(SHEETS_SETUP_HINT);
    else rows = await readSheetValues(link.spreadsheetId, quotedSheetRange(WEEK_TAB, "A1:Z1500"));
  } catch (error) {
    await remember(studentId, link.spreadsheetId, { lastError: messageOf(error) });
    throw error;
  }

  const parsed = parseWeekSchedule(rows);
  const format = assessScheduleFormat(rows, parsed);
  const selected = selectScheduleWeek(parsed, options.weekNo);
  // 動作級別：讀「動作」欄的底色（藍＝1、綠＝2、橘＝3）。只有直接讀 Google 時才有；失敗就略過，
  // 畫面會改用動作名稱推測，不影響同步。
  if (csv == null && sheetsConfigured()) {
    try {
      const col = selected.sessions.flatMap((session) => session.exercises).find((ex) => ex.nameAt)?.nameAt?.col;
      if (col != null) {
        const letter = columnLetter(col);
        const fills = await readColumnFills(link.spreadsheetId, quotedSheetRange(WEEK_TAB, `${letter}1:${letter}1500`));
        for (const session of selected.sessions) {
          for (const ex of session.exercises) {
            const tier = ex.nameAt ? tierFromFill(fills.get(ex.nameAt.row)) : null;
            if (tier) ex.tier = tier;
          }
        }
      }
    } catch {
      /* 讀不到底色就算了 */
    }
  }
  try {
    return await updateDb((db) => {
      const applied = applyWeekSchedule(db, studentId, selected.sessions, {
        weekStart,
        today,
        notes: selected.notes,
      });
      const student = db.students.find((item) => item.id === studentId);
      if (student) {
        student.sheet = {
          spreadsheetId: link.spreadsheetId,
          tab: WEEK_TAB,
          lastSyncedAt: new Date().toISOString(),
          lastError: null,
          format,
        };
        if (!student.spreadsheetId?.trim()) student.spreadsheetId = link.spreadsheetId;
      }
      return { ...applied, tab: WEEK_TAB };
    });
  } catch (error) {
    await remember(studentId, link.spreadsheetId, { lastError: messageOf(error) });
    throw error;
  }
}

/** 這位教練底下所有有試算表的學員。一位失敗不影響其他人。 */
export async function syncCoachWeek(
  coachId: string,
  options: Omit<SyncWeekOptions, "csv"> = {},
): Promise<{ results: SyncAllItem[] }> {
  const targets = await viewDb((db) =>
    db.students
      .filter((student) => student.coachId === coachId && (student.sheet?.spreadsheetId || student.spreadsheetId))
      .map((student) => ({ id: student.id, name: student.name })),
  );
  const results: SyncAllItem[] = [];
  for (const target of targets) {
    try {
      const synced = await syncStudentFromSheet(target.id, options);
      results.push({ studentId: target.id, name: target.name, ...synced });
    } catch (error) {
      results.push({ studentId: target.id, name: target.name, error: messageOf(error) });
    }
  }
  return { results };
}

/** 學生打開今日課表時：距離上次同步超過 5 分鐘就重新讀一次。失敗不影響頁面。 */
export async function maybeAutoSync(studentId: string): Promise<void> {
  if (!sheetsConfigured()) return;
  const link = await viewDb((db) => db.students.find((student) => student.id === studentId)?.sheet ?? null);
  if (!link?.spreadsheetId) return;
  const last = link.lastSyncedAt ? Date.parse(link.lastSyncedAt) : 0;
  if (Date.now() - last < AUTO_SYNC_MS) return;
  try {
    await syncStudentFromSheet(studentId);
  } catch {
    /* 已記錄在 student.sheet.lastError，教練端看得到 */
  }
}

/**
 * 學生記錄／刪除一組之後，把這個動作的紀錄寫回試算表「本週」。
 * 只有這次從「本週」匯入的課（課名以「本週」開頭、列號對得上）才寫回。
 * 舊週期分頁留下的列號不會拿去改「本週」。失敗不影響網站上的紀錄。
 */
export async function writeBackPrescription(studentId: string, prescriptionId: string): Promise<void> {
  if (!sheetsConfigured()) return;
  const link = await viewDb((db) => db.students.find((student) => student.id === studentId)?.sheet ?? null);
  if (!link) return;
  const writes = await viewDb((db) => {
    const prescription = db.prescriptions.find((item) => item.id === prescriptionId);
    const day = prescription ? db.days.find((item) => item.id === prescription.dayId) : undefined;
    if (!day?.blockName.startsWith(`${WEEK_TAB} `) && day?.blockName !== WEEK_TAB) return [];
    return sheetWritesFor(db, prescriptionId, WEEK_TAB);
  });
  if (writes.length === 0) return;
  try {
    await writeSheetCells(link.spreadsheetId, writes);
  } catch (error) {
    await remember(studentId, link.spreadsheetId, { lastError: `寫回失敗：${messageOf(error)}` });
  }
}
