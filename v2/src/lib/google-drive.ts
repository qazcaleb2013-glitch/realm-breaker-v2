/**
 * Google 雲端硬碟（Drive API v3），只用 fetch，不另外裝套件。
 * 授權範圍 drive.file：只看得到這個 App 自己建立的檔案。
 * 需要環境變數 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、GOOGLE_REFRESH_TOKEN。
 */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_NAME = "Realm Breaker 訓練紀錄";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

export function driveConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN);
}

/** OAuth 用戶端是否已設定（還沒授權也算）。 */
export function oauthClientConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

let token: { value: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN ?? "",
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) throw new Error(`雲端硬碟授權失敗：${data.error ?? res.status}`);
  token = { value: data.access_token, exp: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return token.value;
}

/** 雲端硬碟授權目前是不是壞的（例如授權碼過期）。壞掉時 App 連登入都做不到，所以重新授權不能要求先登入。 */
export async function driveAuthBroken(): Promise<boolean> {
  if (!driveConfigured()) return false;
  try { await accessToken(); return false; } catch { return true; }
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${await accessToken()}` } });
  if (!res.ok && res.status !== 206) {
    const text = await res.text().catch(() => "");
    throw new Error(`雲端硬碟錯誤 ${res.status}：${text.slice(0, 200)}`);
  }
  return res;
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

let folder: string | null = null;
export async function folderId(): Promise<string> {
  if (folder) return folder;
  const query = `mimeType='application/vnd.google-apps.folder' and name='${q(FOLDER_NAME)}' and trashed=false`;
  const found = (await (await call(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&spaces=drive`)).json()) as { files: { id: string }[] };
  if (found.files[0]) return (folder = found.files[0].id);
  const created = (await (await call(`${API}/files?fields=id`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  })).json()) as { id: string };
  return (folder = created.id);
}

async function findFile(name: string): Promise<string | null> {
  const query = `name='${q(name)}' and '${await folderId()}' in parents and trashed=false`;
  const r = (await (await call(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&orderBy=modifiedTime desc`)).json()) as { files: { id: string }[] };
  return r.files[0]?.id ?? null;
}

const jsonIds = new Map<string, string>();

export async function readJson<T>(name: string): Promise<T | null> {
  const id = jsonIds.get(name) ?? (await findFile(name));
  if (!id) return null;
  jsonIds.set(name, id);
  const res = await call(`${API}/files/${id}?alt=media`);
  return (await res.json()) as T;
}

/** 檔案目前的版本號（只讀一小段中繼資料，比下載整份 JSON 快很多）。查不到回傳 null。 */
export async function jsonVersion(name: string): Promise<string | null> {
  const id = jsonIds.get(name);
  if (!id) return null;
  try {
    const r = (await (await call(`${API}/files/${id}?fields=version`)).json()) as { version?: string };
    return r.version ?? null;
  } catch { return null; }
}

/** 同 jsonVersion，但還沒用過這個檔也查得到。 */
export async function fileVersion(name: string): Promise<string | null> {
  if (!jsonIds.has(name)) {
    const id = await findFile(name);
    if (!id) return null;
    jsonIds.set(name, id);
  }
  return jsonVersion(name);
}

export async function writeJson(name: string, data: unknown): Promise<string | null> {
  const body = JSON.stringify(data);
  const id = jsonIds.get(name) ?? (await findFile(name));
  if (id) {
    jsonIds.set(name, id);
    const r = await call(`${UPLOAD}/files/${id}?uploadType=media&fields=version`, { method: "PATCH", headers: { "content-type": "application/json" }, body });
    return ((await r.json().catch(() => ({}))) as { version?: string }).version ?? null;
  }
  const boundary = `rb${crypto.randomUUID()}`;
  const meta = JSON.stringify({ name, parents: [await folderId()], mimeType: "application/json" });
  const multipart = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  const created = (await (await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: multipart,
  })).json()) as { id: string };
  jsonIds.set(name, created.id);
  return null;
}

/**
 * 建立可續傳上傳的工作階段，回傳上傳網址。
 * 帶上瀏覽器的 Origin，手機就能直接把檔案 PUT 到 Google，不經過 Vercel。
 */
export async function startResumableUpload(opts: { name: string; mime: string; size: number; origin: string; videoId: string }): Promise<string> {
  const res = await call(`${UPLOAD}/files?uploadType=resumable&fields=id,size,mimeType,appProperties`, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-type": opts.mime,
      "x-upload-content-length": String(opts.size),
      origin: opts.origin,
    },
    body: JSON.stringify({ name: opts.name, parents: [await folderId()], appProperties: { videoId: opts.videoId } }),
  });
  const location = res.headers.get("location");
  if (!location) throw new Error("雲端硬碟沒有回傳上傳網址");
  return location;
}

export async function fileMeta(id: string): Promise<{ id: string; size?: string; mimeType?: string; appProperties?: Record<string, string> } | null> {
  try {
    return (await (await call(`${API}/files/${encodeURIComponent(id)}?fields=id,size,mimeType,appProperties`)).json()) as never;
  } catch {
    return null;
  }
}

/** 串流影片，轉送 Range，讓 iPhone Safari 能播放。 */
export async function streamFile(id: string, range: string | null, download?: string): Promise<Response> {
  const res = await call(`${API}/files/${encodeURIComponent(id)}?alt=media`, { headers: range ? { range } : {} });
  const headers = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "private, max-age=300");
  if (download) headers.set("content-disposition", contentDisposition(download));
  return new Response(res.body, { status: res.status, headers });
}

export async function deleteFile(id: string): Promise<void> {
  await call(`${API}/files/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);
}

/**
 * 把檔案設為「知道連結的任何人可檢視」，教練端才能用 Drive 播放器嵌入播放。
 * 連結是長隨機 ID、猜不到也搜尋不到，但拿到連結的人都能看——這是 RB 已接受的取捨。
 * 只應由 server 端在確認影片屬於該教練學員後呼叫；drive.file 範圍只碰得到 App 自己建的檔案。
 */
export async function shareAnyoneWithLink(id: string): Promise<void> {
  await call(`${API}/files/${encodeURIComponent(id)}/permissions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  });
}

/** 下載檔名：支援中文，ASCII 後備名稱避免舊瀏覽器出錯。 */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export interface DriveRevision { id: string; modifiedTime: string; size?: string }

/** 某個 JSON 檔（例如 db.json）的歷史版本，新的在前。 */
export async function listJsonRevisions(name: string, max = 100): Promise<DriveRevision[]> {
  const id = jsonIds.get(name) ?? (await findFile(name));
  if (!id) return [];
  jsonIds.set(name, id);
  const r = (await (await call(`${API}/files/${id}/revisions?fields=revisions(id,modifiedTime,size)&pageSize=200`)).json()) as { revisions?: DriveRevision[] };
  return (r.revisions ?? []).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime)).slice(0, max);
}

/** 讀某個歷史版本的內容。 */
export async function readJsonRevision<T>(name: string, revisionId: string): Promise<T | null> {
  const id = jsonIds.get(name) ?? (await findFile(name));
  if (!id) return null;
  jsonIds.set(name, id);
  const res = await call(`${API}/files/${id}/revisions/${encodeURIComponent(revisionId)}?alt=media`);
  return (await res.json()) as T;
}

/**
 * 另一個資料夾（放在「我的雲端硬碟」最上層，App 自己建立）。
 * 和 App 的主資料夾分開：主資料夾為了嵌入影片設成知道連結的人可看，這裡不分享，只有擁有者看得到。
 */
const privateFolders = new Map<string, string>();
async function privateFolderId(folderName: string): Promise<string> {
  const known = privateFolders.get(folderName);
  if (known) return known;
  const query = `mimeType='application/vnd.google-apps.folder' and name='${q(folderName)}' and 'root' in parents and trashed=false`;
  const found = (await (await call(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&spaces=drive`)).json()) as { files: { id: string }[] };
  const id = found.files[0]?.id ?? ((await (await call(`${API}/files?fields=id`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: folderName, mimeType: "application/vnd.google-apps.folder", parents: ["root"] }),
  })).json()) as { id: string }).id;
  privateFolders.set(folderName, id);
  return id;
}

/** 寫一個文字檔到上面那種不分享的資料夾；同名檔存在就覆寫內容。回傳檔案 id。 */
export async function writePrivateText(folderName: string, name: string, body: string, mime = "text/plain"): Promise<string> {
  const parent = await privateFolderId(folderName);
  const query = `name='${q(name)}' and '${parent}' in parents and trashed=false`;
  const existing = ((await (await call(`${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&orderBy=modifiedTime desc`)).json()) as { files: { id: string }[] }).files[0]?.id;
  const type = `${mime}; charset=UTF-8`;
  if (existing) {
    await call(`${UPLOAD}/files/${existing}?uploadType=media`, { method: "PATCH", headers: { "content-type": type }, body });
    return existing;
  }
  const boundary = `rb${crypto.randomUUID()}`;
  const meta = JSON.stringify({ name, parents: [parent], mimeType: mime });
  const multipart = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${type}\r\n\r\n${body}\r\n--${boundary}--`;
  return ((await (await call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: multipart,
  })).json()) as { id: string }).id;
}
