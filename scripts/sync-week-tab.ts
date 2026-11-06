/**
 * 把學員試算表的「本週」匯入網站課表。不改寫試算表，不刪其他學員。
 *
 *   npx vite-node scripts/sync-week-tab.ts
 *   npx vite-node scripts/sync-week-tab.ts --student 小呂
 *   npx vite-node scripts/sync-week-tab.ts --week-start 2026-11-02 --week 6
 *   npx vite-node scripts/sync-week-tab.ts --student 小呂 --csv ./week.csv
 *   npx vite-node scripts/sync-week-tab.ts --dry-run
 *
 * 直接讀 Google 時需要 GOOGLE_SERVICE_ACCOUNT_EMAIL、GOOGLE_SERVICE_ACCOUNT_KEY，
 * 且試算表已分享給服務帳戶。有 BLOB_READ_WRITE_TOKEN 時寫入 Blob，否則寫入本機 data/db.json。
 */
import { readFileSync } from "node:fs";
import { quotedSheetRange, readSheetValues, sheetsConfigured } from "../src/lib/google-sheets";
import { parseCsv } from "../src/lib/imports/sheet-log-parser";
import { parseWeekSchedule, selectScheduleWeek } from "../src/lib/imports/week-tab-parser";
import { syncStudentFromSheet } from "../src/lib/sheet-sync";
import { viewDb } from "../src/lib/store";
import { KNOWN_STUDENT_SHEETS } from "../src/lib/student-sheets";
import { SHEETS_SETUP_HINT, WEEK_TAB } from "../src/lib/week-tab";

const args = process.argv.slice(2);

function flag(name: string): string | undefined {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} 需要一個值`);
  }
  return value;
}

async function main() {
  const dryRun = args.includes("--dry-run");
  const studentQuery = flag("--student");
  const weekStart = flag("--week-start");
  const weekRaw = flag("--week");
  const csvPath = flag("--csv");
  const weekNo = weekRaw != null ? Number(weekRaw) : undefined;
  if (weekNo != null && !Number.isInteger(weekNo)) throw new Error("--week 請填整數");
  if (csvPath && !studentQuery) throw new Error("--csv 要搭配 --student，一次一位");

  const dbTarget = process.env.BLOB_READ_WRITE_TOKEN ? "Blob（正式資料庫）" : "本機 data/db.json";
  console.log(`資料庫：${dbTarget}`);
  console.log(`分頁：${WEEK_TAB}`);
  if (!dryRun && process.env.BLOB_READ_WRITE_TOKEN) {
    console.log("注意：這次會寫入 Blob。只替換這些學員本週由試算表來的課。");
  }

  const students = await viewDb((db) =>
    db.students.map((student) => ({
      id: student.id,
      name: student.name,
      spreadsheetId: student.sheet?.spreadsheetId?.trim() || student.spreadsheetId?.trim() || "",
    })),
  );
  const targets = students.filter((student) => {
    if (!student.spreadsheetId) return false;
    if (!studentQuery) return true;
    return student.id === studentQuery || student.name === studentQuery;
  });
  if (studentQuery && targets.length === 0) {
    const known = KNOWN_STUDENT_SHEETS.find((row) => row.name === studentQuery);
    console.error(`資料庫裡找不到「${studentQuery}」。`);
    if (known) console.error(`名單上的 spreadsheetId 是 ${known.spreadsheetId}，但這份資料庫還沒有這位學員。請用網站教練頁匯入，或先建立帳號。`);
    console.error(`目前資料庫：${students.map((student) => student.name).join("、") || "（沒有學員）"}`);
    process.exitCode = 1;
    return;
  }
  if (targets.length === 0) {
    console.error("沒有已連結試算表的學員。");
    process.exitCode = 1;
    return;
  }

  const csv = csvPath ? readFileSync(csvPath, "utf8") : undefined;
  if (!csv && !sheetsConfigured()) {
    console.error(SHEETS_SETUP_HINT);
    console.error("14 位學員：");
    for (const row of KNOWN_STUDENT_SHEETS) console.error(`- ${row.name}  ${row.spreadsheetId}`);
    process.exitCode = 1;
    return;
  }

  for (const student of targets) {
    if (dryRun) {
      const rows = csv
        ? parseCsv(csv)
        : await readSheetValues(student.spreadsheetId, quotedSheetRange(WEEK_TAB, "A1:Z1500"));
      const selected = selectScheduleWeek(parseWeekSchedule(rows), weekNo);
      console.log(
        `${student.name}：${selected.sessions.length} 堂（${selected.sessions
          .map((session) => `W${session.weekNo}D${session.dayNo} ${session.exercises.map((exercise) => exercise.name).join("、")}`)
          .join(" | ") || "沒有課"}）`,
      );
      for (const note of selected.notes) console.log(`  註：${note}`);
      continue;
    }
    try {
      const result = await syncStudentFromSheet(student.id, {
        ...(csv ? { csv } : {}),
        ...(weekStart ? { weekStart } : {}),
        ...(weekNo != null ? { weekNo } : {}),
      });
      console.log(`${student.name}：匯入 ${result.imported} 堂，今天 ${result.todayKey ?? "沒有對到"}，起始 ${result.weekStart}`);
      for (const note of result.notes) console.log(`  註：${note}`);
    } catch (error) {
      console.error(`${student.name}：${error instanceof Error ? error.message : "同步失敗"}`);
      process.exitCode = 1;
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
