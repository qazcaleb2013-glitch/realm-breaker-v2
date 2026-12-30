import { getCache } from "@vercel/functions";

/**
 * 整份資料的壓縮快照放在 Vercel 的區域快取，新開的伺服器先從這裡拿，不用每次向資料庫下載整份
 * （Supabase 免費方案每月傳出 5 GB）。拿不到就回 null，改向資料庫要，功能不受影響。
 * 快取單筆上限 2 MB，超過就分段。
 */
export interface Snapshot { version: number; body: string }
export interface SnapshotCache {
  get(key: string): Promise<Snapshot | null>;
  set(key: string, snapshot: Snapshot): Promise<void>;
}

const PART = 1_500_000;
const TTL = 30 * 24 * 3600;

export const runtimeSnapshotCache: SnapshotCache = {
  async get(key) {
    try {
      const cache = getCache({ namespace: "rb-db" });
      const head = (await cache.get(key)) as { version: number; parts: number } | null;
      if (!head) return null;
      const parts = await Promise.all(Array.from({ length: head.parts }, (_, i) => cache.get(`${key}:${head.version}:${i}`)));
      if (!parts.every((p) => typeof p === "string")) return null;
      return { version: head.version, body: parts.join("") };
    } catch (error) {
      console.error("讀快照快取失敗", error);
      return null;
    }
  },
  async set(key, { version, body }) {
    try {
      const cache = getCache({ namespace: "rb-db" });
      const parts = Math.ceil(body.length / PART);
      for (let i = 0; i < parts; i++) await cache.set(`${key}:${version}:${i}`, body.slice(i * PART, (i + 1) * PART), { ttl: TTL });
      await cache.set(key, { version, parts }, { ttl: TTL });
    } catch (error) {
      console.error("寫快照快取失敗", error);
    }
  },
};
