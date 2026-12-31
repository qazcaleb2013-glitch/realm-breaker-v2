import { isCatalogExerciseName } from "@/lib/exercise-catalog";
import type { CustomExerciseEntry, Database } from "@/lib/types";

const MAX_CUSTOM_PER_COACH = 200;
const PLACEHOLDER_NAMES = new Set(["新動作"]);

const norm = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

/**
 * 記錄教練在排課中使用過的自訂動作名稱（透過 db.ts 的 mutateDb 寫入 db.customExercises）。
 * - 內建動作庫已有的名稱與別名不會重複記錄
 * - 空白與占位名稱（「新動作」）略過
 * - 同一教練內不分大小寫與空白去重，更新最後使用時間與使用次數
 */
export function recordCustomExercises(
  db: Database,
  coachId: string,
  exerciseNames: readonly string[],
  nowIso: string = new Date().toISOString(),
): string[] {
  const toRecord: string[] = [];
  const seenBatch = new Set<string>();
  for (const raw of exerciseNames) {
    const name = raw.trim().slice(0, 60);
    const nk = norm(name);
    if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isCatalogExerciseName(name) || seenBatch.has(nk)) continue;
    seenBatch.add(nk);
    toRecord.push(name);
  }
  if (toRecord.length === 0) return [];

  const all = db.customExercises ? [...db.customExercises] : [];
  const others = all.filter((e) => e.coachId !== coachId);
  const mine = all.filter((e) => e.coachId === coachId);
  const byNorm = new Map<string, CustomExerciseEntry>();
  for (const entry of mine) {
    const nk = norm(entry.name);
    if (nk && !isCatalogExerciseName(entry.name)) byNorm.set(nk, entry);
  }

  for (const name of toRecord) {
    const nk = norm(name);
    const existing = byNorm.get(nk);
    if (existing) {
      byNorm.set(nk, {
        coachId,
        name,
        lastUsedAt: nowIso,
        count: (existing.count || 1) + 1,
      });
    } else {
      byNorm.set(nk, { coachId, name, lastUsedAt: nowIso, count: 1 });
    }
  }

  const nextMine = [...byNorm.values()]
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt) || b.count - a.count)
    .slice(0, MAX_CUSTOM_PER_COACH);

  db.customExercises = [...others, ...nextMine];
  return toRecord;
}

/**
 * 取得這位教練可用於排課自動完成的自訂動作名稱清單（依最近使用排序）。
 * 除了 db.customExercises，也會回溯這位教練名下學員既有課表中的自訂名稱，
 * 讓改版前已排過的自訂動作立刻就能被搜尋到。
 */
export function getCoachCustomExercises(db: Database, coachId: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const name = raw.trim();
    const nk = norm(name);
    if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isCatalogExerciseName(name) || seen.has(nk)) return;
    seen.add(nk);
    out.push(name);
  };

  // 1. 先放已記錄的自訂動作（最近使用優先）
  const stored = (db.customExercises ?? [])
    .filter((e) => e.coachId === coachId)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt) || b.count - a.count);
  for (const e of stored) push(e.name);

  // 2. 補充這位教練既有課表中的歷史自訂名稱（從最新處方往回掃）
  const studentIds = new Set(db.students.filter((s) => s.coachId === coachId).map((s) => s.id));
  if (studentIds.size > 0) {
    for (let i = db.prescriptions.length - 1; i >= 0; i--) {
      const p = db.prescriptions[i];
      if (!studentIds.has(p.studentId)) continue;
      push(p.exercise);
      if (out.length >= MAX_CUSTOM_PER_COACH) break;
    }
  }

  return out;
}
