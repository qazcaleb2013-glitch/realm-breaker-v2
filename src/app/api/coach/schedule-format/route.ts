import { requireCoach } from "@/lib/auth";
import { quotedSheetRange, readSheetValues, sheetsConfigured } from "@/lib/google-sheets";
import { parseCsv } from "@/lib/imports/sheet-log-parser";
import { canonicalTemplateCsv, toCanonicalCsv } from "@/lib/schedule-format";
import { fail, messageOf } from "@/lib/request";
import { viewDb } from "@/lib/store";
import { SHEETS_SETUP_HINT, WEEK_TAB } from "@/lib/week-tab";


function csvResponse(csv: string, filename: string) {
  return new Response(`﻿${csv}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * 標準課表格式。
 * - `?template=1`：空白範本 CSV。
 * - `?studentId=`：把這位學員目前的「本週」轉成標準格式 CSV（讀 Google；沒設定服務帳戶就請教練改貼 CSV）。
 */
export async function GET(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const url = new URL(request.url);
  if (url.searchParams.get("template")) return csvResponse(canonicalTemplateCsv(), "標準課表範本.csv");

  const studentId = url.searchParams.get("studentId") ?? "";
  const student = await viewDb((db) => {
    const found = db.students.find((item) => item.id === studentId && item.coachId === gate.id);
    return found
      ? { name: found.name, spreadsheetId: found.sheet?.spreadsheetId?.trim() || found.spreadsheetId?.trim() || "" }
      : null;
  });
  if (!student) return fail("找不到學員", 404);
  if (!student.spreadsheetId) return fail("這位學員沒有連結試算表");
  if (!sheetsConfigured()) return fail(SHEETS_SETUP_HINT);
  try {
    const rows = await readSheetValues(student.spreadsheetId, quotedSheetRange(WEEK_TAB, "A1:Z1500"));
    return csvResponse(toCanonicalCsv(rows), `${student.name}-標準格式.csv`);
  } catch (error) {
    return fail(messageOf(error));
  }
}

/** 貼上任何版面的「本週」CSV，回傳標準格式 CSV（不寫入資料庫）。 */
export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    /* 下面統一回應 */
  }
  const csv = typeof (body as { csv?: unknown } | null)?.csv === "string" ? (body as { csv: string }).csv : "";
  if (!csv.trim()) return fail("請貼上「本週」分頁的 CSV");
  if (csv.length > 500_000) return fail("CSV 太大（超過 500KB）");
  return Response.json({ csv: toCanonicalCsv(parseCsv(csv.replace(/^﻿/, ""))) });
}
