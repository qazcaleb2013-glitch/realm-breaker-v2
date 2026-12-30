import type { PostgresStore } from "@/lib/db-postgres";
import type { Database } from "@/lib/types";

/** 搬資料：db.json → Postgres，搬完整份讀回來逐欄核對。只讀來源，不改也不刪原本的 db.json。 */
export interface CheckRow { collection: string; source: number; target: number; same: boolean }
export interface MigrationReport { ok: boolean; written: number; version: number; checks: CheckRow[] }

const count = (v: unknown) => (v === undefined ? 0 : Array.isArray(v) ? v.length : 1);

/** 逐欄比筆數和內容（含順序）。 */
export function compareDatabases(source: Database, target: Database): CheckRow[] {
  const a = source as unknown as Record<string, unknown>;
  const b = target as unknown as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((collection) => {
    // 來源沒有、目的地補了空陣列，視為相同
    const left = a[collection] === undefined && Array.isArray(b[collection]) && (b[collection] as unknown[]).length === 0 ? [] : a[collection];
    return { collection, source: count(left), target: count(b[collection]), same: JSON.stringify(left) === JSON.stringify(b[collection]) };
  });
}

export async function migrate(store: PostgresStore, source: Database, sourceVersion: string | null): Promise<MigrationReport> {
  if (!Array.isArray(source.users) || !Array.isArray(source.students) || source.users.length === 0) {
    throw new Error("來源看起來不是完整的資料檔（沒有帳號），沒有搬");
  }
  const { written, version } = await store.replaceAll(source, sourceVersion);
  const checks = compareDatabases(source, await store.dump());
  return { ok: checks.every((c) => c.same), written, version, checks };
}
