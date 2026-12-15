import { driveConfigured, readJson, writeJson } from "@/lib/google-drive";

/**
 * 輔助項休息倒數的推播記號（每個帳號一個）。
 * 以前存在 db.json 裡，每按一次休息倒數就要把整份十幾 MB 的 db.json 下載、上傳兩次，
 * 剛好和學員記錄的那一組同時寫入，兩邊互相蓋掉，記好的組就不見了。
 * 現在放在獨立的小檔（push-rest.json），跟訓練資料完全分開。
 */
const FILE = "push-rest.json";
type Tokens = Record<string, string>;

const local: Tokens = {};
let queue: Promise<unknown> = Promise.resolve();

async function load(): Promise<Tokens> {
  if (!driveConfigured()) return { ...local };
  return (await readJson<Tokens>(FILE).catch(() => null)) ?? {};
}

async function save(tokens: Tokens): Promise<void> {
  if (!driveConfigured()) {
    for (const k of Object.keys(local)) delete local[k];
    Object.assign(local, tokens);
    return;
  }
  await writeJson(FILE, tokens);
}

function update(fn: (t: Tokens) => boolean): Promise<void> {
  const run = queue.catch(() => undefined).then(async () => {
    const t = await load();
    if (fn(t)) await save(t);
  });
  queue = run;
  return run;
}

export async function getRestToken(userId: string): Promise<string | null> {
  await queue.catch(() => undefined);
  return (await load())[userId] ?? null;
}

export function setRestToken(userId: string, token: string): Promise<void> {
  return update((t) => { if (t[userId] === token) return false; t[userId] = token; return true; });
}

/** 只有記號還是同一個時才清掉（被新的倒數取代就不動）。 */
export function clearRestToken(userId: string, token: string | null): Promise<void> {
  return update((t) => { if (!token || t[userId] !== token) return false; delete t[userId]; return true; });
}
