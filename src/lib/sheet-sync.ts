/**
 * 試算表同步（伺服器端）：讀課表、寫回組紀錄。純邏輯在 sheet-program.ts。
 */
import { parseRbProgram } from "@/lib/imports/rb-program-parser";
import { quoteTab, readSheetValues, sheetsConfigured, writeSheetCells } from "@/lib/google-sheets";
import { applySheetProgram, sheetWritesFor, type ApplyResult } from "@/lib/sheet-program";
import { updateDb, viewDb } from "@/lib/store";
import type { StudentSheetLink } from "@/lib/domain";

/** 自動同步的最短間隔 */
const AUTO_SYNC_MS = 5 * 60_000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "同步失敗";
}

async function linkOf(studentId: string): Promise<StudentSheetLink | null> {
  return viewDb((db) => db.students.find((s) => s.id === studentId)?.sheet ?? null);
}

async function recordStatus(studentId: string, patch: Partial<StudentSheetLink>) {
  await updateDb((db) => {
    const student = db.students.find((s) => s.id === studentId);
    if (student?.sheet) student.sheet = { ...student.sheet, ...patch };
  });
}

/** 從試算表讀課表並更新資料庫。失敗時記下錯誤並丟出。 */
export async function syncStudentFromSheet(studentId: string): Promise<ApplyResult> {
  const link = await linkOf(studentId);
  if (!link) throw new Error("這位學員沒有連結試算表");
  try {
    const rows = await readSheetValues(link.spreadsheetId, `${quoteTab(link.tab)}!A1:Z1500`);
    const program = parseRbProgram(rows);
    if (program.sessions.length === 0) throw new Error(`分頁「${link.tab}」裡找不到 WEEK／DAY 課表`);
    return await updateDb((db) => {
      const result = applySheetProgram(db, studentId, program, link.tab);
      const student = db.students.find((s) => s.id === studentId);
      if (student?.sheet) {
        student.sheet = { ...student.sheet, lastSyncedAt: new Date().toISOString(), lastError: null };
      }
      return result;
    });
  } catch (error) {
    await recordStatus(studentId, { lastError: messageOf(error) });
    throw error;
  }
}

/** 學生打開今日課表時：距離上次同步超過 5 分鐘就重新讀一次。失敗不影響頁面。 */
export async function maybeAutoSync(studentId: string): Promise<void> {
  if (!sheetsConfigured()) return;
  const link = await linkOf(studentId);
  if (!link) return;
  const last = link.lastSyncedAt ? Date.parse(link.lastSyncedAt) : 0;
  if (Date.now() - last < AUTO_SYNC_MS) return;
  try {
    await syncStudentFromSheet(studentId);
  } catch {
    /* 已記錄在 student.sheet.lastError，教練端看得到 */
  }
}

/** 學生記錄／刪除一組之後，把這個動作的紀錄寫回試算表。失敗不影響網站上的紀錄。 */
export async function writeBackPrescription(studentId: string, prescriptionId: string): Promise<void> {
  if (!sheetsConfigured()) return;
  const target = await viewDb((db) => {
    const link = db.students.find((s) => s.id === studentId)?.sheet;
    if (!link) return null;
    return { link, writes: sheetWritesFor(db, prescriptionId, link.tab) };
  });
  if (!target || target.writes.length === 0) return;
  try {
    await writeSheetCells(target.link.spreadsheetId, target.writes);
  } catch (error) {
    await recordStatus(studentId, { lastError: `寫回失敗：${messageOf(error)}` });
  }
}
