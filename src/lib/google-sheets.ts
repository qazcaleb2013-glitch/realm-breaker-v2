/**
 * Google 試算表讀寫（服務帳戶）。不用額外套件：用 node:crypto 簽 JWT 換 access token。
 *
 * 環境變數：
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL  服務帳戶 Email（xxx@xxx.iam.gserviceaccount.com）
 *   GOOGLE_SERVICE_ACCOUNT_KEY    服務帳戶私鑰（JSON 金鑰裡的 private_key，整段貼上，\n 可保留成字面）
 * 試算表要分享給服務帳戶 Email（編輯者）。
 */
import { createSign } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

let cached: { token: string; expiresAt: number } | null = null;

export function sheetsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_KEY);
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) {
    const missing = [!email && "GOOGLE_SERVICE_ACCOUNT_EMAIL", !key && "GOOGLE_SERVICE_ACCOUNT_KEY"].filter(Boolean).join("、");
    throw new Error(`這次部署讀不到 ${missing}。請確認 Vercel 環境變數名稱正確、有勾選 Production，並在新增後重新部署。`);
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(
    JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${base64url(signer.sign(key))}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !data.access_token) {
    throw new Error(`Google 登入失敗：${data.error_description ?? response.status}`);
  }
  cached = { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await accessToken();
  const response = await fetch(url, {
    ...init,
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!response.ok) {
    const message = data.error?.message ?? String(response.status);
    if (response.status === 403 || response.status === 404) {
      throw new Error(`讀不到試算表：請確認已分享給服務帳戶，且分頁名稱正確（${message}）`);
    }
    throw new Error(`Google 試算表錯誤：${message}`);
  }
  return data;
}

/**
 * 分頁名稱的全形英數與標點（U+FF01–U+FF5E，含全形句點 U+FF0E「．」）轉成半形，
 * 表意空白 U+3000 轉成一般空白。中文輸入法全形模式常把「境界滅殺者.改」打成
 * 「境界滅殺者．改」，Google 會回 Unable to parse range。
 * 只折這些與 ASCII 對得上的字，不動「。」「、」「・」。
 */
export function normalizeSheetTab(tab: string): string {
  let out = "";
  for (const ch of tab) {
    const code = ch.codePointAt(0)!;
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
    else if (code === 0x3000) out += " ";
    else out += ch;
  }
  return out.trim();
}

/** 'A 分頁' → "'A 分頁'"（分頁名有空白或符號時 A1 範圍要加引號）。先正規化全形標點。 */
export function quoteTab(tab: string): string {
  return `'${normalizeSheetTab(tab).replace(/'/g, "''")}'`;
}

/** 同步讀取用的 A1 範圍，例如 "'境界滅殺者.改'!A1:Z1500"。 */
export function quotedSheetRange(tab: string, cells: string): string {
  return `${quoteTab(tab)}!${cells}`;
}

export async function readSheetValues(spreadsheetId: string, range: string): Promise<string[][]> {
  const data = await call<{ values?: string[][] }>(
    `${API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
  );
  return data.values ?? [];
}

/**
 * 讀一欄的儲存格底色（effectiveFormat.backgroundColor）。回傳 sheet 列號（1 起）→ 顏色。
 * 只用來判斷動作級別，失敗時由呼叫端忽略。
 */
export async function readColumnFills(
  spreadsheetId: string,
  range: string,
): Promise<Map<number, { red?: number; green?: number; blue?: number }>> {
  const fields = "sheets(data(startRow,rowData(values(effectiveFormat(backgroundColor)))))";
  const data = await call<{
    sheets?: { data?: { startRow?: number; rowData?: { values?: { effectiveFormat?: { backgroundColor?: { red?: number; green?: number; blue?: number } } }[] }[] }[] }[];
  }>(
    `${API}/${encodeURIComponent(spreadsheetId)}?includeGridData=true&ranges=${encodeURIComponent(range)}&fields=${encodeURIComponent(fields)}`,
  );
  const out = new Map<number, { red?: number; green?: number; blue?: number }>();
  for (const block of data.sheets?.[0]?.data ?? []) {
    const start = block.startRow ?? 0;
    (block.rowData ?? []).forEach((row, index) => {
      const color = row.values?.[0]?.effectiveFormat?.backgroundColor;
      if (color) out.set(start + index + 1, color);
    });
  }
  return out;
}

export interface CellWrite {
  /** A1 範圍，例如 "'境界滅殺者.改'!G104" */
  range: string;
  value: string | number;
}

export async function writeSheetCells(spreadsheetId: string, writes: CellWrite[]): Promise<void> {
  if (writes.length === 0) return;
  await call(`${API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      data: writes.map((w) => ({ range: w.range, values: [[w.value]] })),
    }),
  });
}

/** 從試算表網址或 ID 取出 spreadsheetId。 */
export function spreadsheetIdFrom(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : null;
}

/** 0 起的欄號 → 欄字母（0 → A、26 → AA）。 */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
