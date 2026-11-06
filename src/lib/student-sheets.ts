import type { Database, Student } from "@/lib/domain";
import { spreadsheetIdFrom } from "@/lib/google-sheets";
import { WEEK_TAB } from "@/lib/week-tab";

/**
 * 14 位正式學員的試算表對照（姓名 → spreadsheetId）。
 *
 * 生產環境 Blob 的 db.json 已經有 spreadsheetId 與 sheetUrl。
 * `ensureStudentSheetLinks` 只在 spreadsheetId／sheetUrl 都空著時補上，不刪學員、不清課表、不重置 Blob。
 * 同步分頁一律對齊「本週」：缺 sheet 時補上，舊的週期分頁名改成「本週」並清掉過期的同步時間。
 * 本機 seed 的固定 id（stu-zhongzhe、stu-guanlin）對到仲哲、冠霖，方便示範開表，不必匯入歷史。
 */
export const KNOWN_STUDENT_SHEETS: readonly { name: string; spreadsheetId: string }[] = [
  { name: "仲哲", spreadsheetId: "14gERc0vcekcq9-LABbKwnRSMyRBTpZrPPrxzymp-5zQ" },
  { name: "小呂", spreadsheetId: "1519ZbFVq6JzVM7-WVvpE96d6xq9M3xt4hM3bVrEgaKc" },
  { name: "宗翰", spreadsheetId: "13SolXV3WP_4NPNIvrE_sms5Pf-RGG3flsKgrBWOIZDY" },
  { name: "家宏", spreadsheetId: "1-_ZGfayGQj33vMLYyvjyaGh5CJGtZ2Ool-FuqkL2aNA" },
  { name: "Lo", spreadsheetId: "1-lr4yWIhFK9Pt27GxYyBDxB8pQhBQKz_9ddv2Ql5WMo" },
  { name: "維軒", spreadsheetId: "1-umDJINee47Hvc_Z1kUCrbsJ8xh8qmSZlqUFUeD7tY4" },
  { name: "景威", spreadsheetId: "1-Kyi8yfSG3S05AaWY1-iAmBoJsfHTrg69w6T79Ox4Ng" },
  { name: "冠霖", spreadsheetId: "18NzdiCzRSA_Zg3jzkIDNd8KeLoS35_AEURHbtWzx4Bs" },
  { name: "伯燦", spreadsheetId: "10lnacPQtgUWQEhiMvlDJldJ1CG4uXB3qqH2mzH2f0o8" },
  { name: "Gibson", spreadsheetId: "161nJ7UynECrYGWstQGv__upvKSiRLIiDm-2rZgSsA2w" },
  { name: "垣融", spreadsheetId: "119DdTxLRlOcUE2HabGPV0_Vn37YkxXxhN9Aa_J8NC4U" },
  { name: "Cheuk lun Wu", spreadsheetId: "14rbloSNWJb3IPWi0C7ZY_G5nH2UDNyIMCXHrzOIAWtg" },
  { name: "維洋", spreadsheetId: "148Daq69HrXojc2m4fRkteeE-jvAzam-tsBLs0PAoD0s" },
  { name: "書亞", spreadsheetId: "10uy3DuavFtXPFEz_9w0zxoVMLAHpRocOr9vBN-GcAkY" },
];

/** 本機示範帳的 id。正式學員 id 不同，以姓名對照，且已有連結時不會套用。 */
const DEMO_STUDENT_IDS: Record<string, string> = {
  "stu-zhongzhe": "仲哲",
  "stu-guanlin": "冠霖",
};

const BY_NAME = new Map(KNOWN_STUDENT_SHEETS.map((row) => [row.name, row.spreadsheetId]));

export function sheetEditUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

type SheetCarrier = Pick<Student, "spreadsheetId" | "sheetUrl" | "sheet">;

/** 開啟用網址：先用 sheetUrl，否則用 spreadsheetId，再否則用同步連結上的 id。 */
export function resolveStudentSheetUrl(student: SheetCarrier): string | null {
  const url = student.sheetUrl?.trim();
  if (url) return url;
  const id = student.spreadsheetId?.trim() || student.sheet?.spreadsheetId?.trim();
  return id ? sheetEditUrl(id) : null;
}

function knownSpreadsheetId(student: Student): string | undefined {
  return BY_NAME.get(student.name.trim()) ?? BY_NAME.get(DEMO_STUDENT_IDS[student.id] ?? "");
}

/**
 * 補上缺漏的試算表連結。已有 spreadsheetId 或 sheetUrl 的學員維持原值。
 * 不新增學員、不刪除欄位、不改課表。可重複執行。
 */
export function ensureStudentSheetLinks(db: Database): Database {
  for (const student of db.students) {
    const hadId = Boolean(student.spreadsheetId?.trim());
    const hadUrl = Boolean(student.sheetUrl?.trim());
    if (!hadId && hadUrl) {
      const parsed = spreadsheetIdFrom(student.sheetUrl ?? "");
      if (parsed) student.spreadsheetId = parsed;
    } else if (!hadId && !hadUrl) {
      const known = knownSpreadsheetId(student);
      if (known) student.spreadsheetId = known;
    }
    if (!student.sheetUrl?.trim() && student.spreadsheetId?.trim()) {
      student.sheetUrl = sheetEditUrl(student.spreadsheetId.trim());
    }
    alignWeekTab(student);
  }
  return db;
}

/** 有試算表 id 就保證 sheet.tab 是「本週」。不改 id、不刪課表。 */
function alignWeekTab(student: Student) {
  const id = student.spreadsheetId?.trim() || student.sheet?.spreadsheetId?.trim();
  if (!id) return;
  if (!student.sheet) {
    student.sheet = { spreadsheetId: id, tab: WEEK_TAB, lastSyncedAt: null, lastError: null };
    return;
  }
  if (student.sheet.tab !== WEEK_TAB) {
    student.sheet = { ...student.sheet, tab: WEEK_TAB, lastSyncedAt: null, lastError: null };
  }
}
