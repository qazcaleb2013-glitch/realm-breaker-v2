import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BlobNotFoundError, get, head, put } from "@vercel/blob";
import type { Database } from "@/lib/domain";
import { createSeed } from "@/lib/seed";
import { ensureStudentSheetLinks } from "@/lib/student-sheets";

const BLOB_PATH = "db/db.json";
const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const dataDir = process.env.VERCEL
  ? "/tmp/strength-training-log"
  : path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "db.json");

let chain: Promise<unknown> = Promise.resolve();

function normalizeDb(db: Database): Database {
  for (const k of ["users","students","coaches","days","prescriptions","setLogs","readiness","decisions","notifications","baselines"] as const) {
    if (!Array.isArray(db[k])) (db as unknown as Record<string, unknown[]>)[k] = [];
  }
  // 補缺漏的學員試算表連結。不寫回、不刪資料；下次教練存檔才會一併寫入。
  ensureStudentSheetLinks(db);
  return db;
}

// ---------- local file backend ----------
function readFileDb(): Database {
  try {
    return normalizeDb(JSON.parse(readFileSync(dbPath, "utf8")) as Database);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const seeded = createSeed();
    writeFileDb(seeded);
    return seeded;
  }
}
function writeFileDb(db: Database) {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(dbPath, JSON.stringify(db, null, 2));
}

// ---------- Vercel Blob backend ----------
type Loaded = { db: Database; etag: string | null };

async function headEtag(): Promise<string | null> {
  try {
    return (await head(BLOB_PATH)).etag ?? null;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

async function readBlobDb(): Promise<Loaded> {
  // ETag from head() first (same format put() expects for ifMatch). If the blob changes
  // between head and get, the later conditional put fails and we retry — never lost writes.
  const headTag = await headEtag();
  const res = headTag ? await get(BLOB_PATH, { access: "private", useCache: false }) : null;
  if (!res || res.statusCode !== 200) {
    const seeded = createSeed();
    try {
      const r = await put(BLOB_PATH, JSON.stringify(seeded), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: "application/json",
      });
      return { db: seeded, etag: r.etag ?? null };
    } catch {
      // Another instance seeded concurrently; read theirs.
      const again = await get(BLOB_PATH, { access: "private", useCache: false });
      if (!again || again.statusCode !== 200) throw new Error("無法讀取資料庫");
      const text = await new Response(again.stream).text();
      return { db: normalizeDb(JSON.parse(text) as Database), etag: await headEtag() };
    }
  }
  const text = await new Response(res.stream).text();
  return { db: normalizeDb(JSON.parse(text) as Database), etag: headTag };
}

async function writeBlobDb(db: Database, etag: string | null) {
  await put(BLOB_PATH, JSON.stringify(db), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    ...(etag ? { ifMatch: etag } : {}),
  });
}

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function updateDb<T>(mutator: (db: Database) => T): Promise<T> {
  return serialize(async () => {
    if (!useBlob()) {
      const db = readFileDb();
      const result = mutator(db);
      writeFileDb(db);
      return result;
    }
    // Optimistic concurrency across serverless instances (ETag ifMatch), retry on conflict.
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      const { db, etag } = await readBlobDb();
      const result = mutator(db);
      try {
        await writeBlobDb(db, etag);
        return result;
      } catch (error) {
        lastError = error;
        await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
      }
    }
    throw lastError;
  });
}

export function viewDb<T>(reader: (db: Database) => T): Promise<T> {
  return serialize(async () => {
    const db = useBlob() ? (await readBlobDb()).db : readFileDb();
    return reader(db);
  });
}

export function resetDb(): Promise<Database> {
  return updateDb((db) => {
    const seeded = createSeed();
    db.users = seeded.users;
    db.students = seeded.students;
    db.coaches = seeded.coaches;
    db.days = seeded.days;
    db.prescriptions = seeded.prescriptions;
    db.setLogs = seeded.setLogs;
    db.readiness = seeded.readiness;
    db.decisions = seeded.decisions;
    db.notifications = seeded.notifications;
    db.baselines = seeded.baselines;
    db.competitions = [];
    return db;
  });
}
