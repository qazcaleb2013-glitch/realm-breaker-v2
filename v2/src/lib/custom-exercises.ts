import { newId } from "@/lib/db";
import {
  CATALOG_PATTERNS,
  EQUIPMENT_GROUPS,
  EQUIPMENT_GROUP_DEFAULT_DETAIL,
  isCatalogExerciseName,
  type CatalogPatternKey,
  type CatalogRole,
  type EquipmentGroupKey,
} from "@/lib/exercise-catalog";
import type { CustomExerciseEntry, Database } from "@/lib/types";

const MAX_CUSTOM_PER_COACH = 200;
const PLACEHOLDER_NAMES = new Set(["新動作"]);
const VALID_EQUIP = new Set<string>(EQUIPMENT_GROUPS.map((g) => g.key));
const VALID_PATTERNS = new Set<string>(CATALOG_PATTERNS.map((p) => p.key));

const norm = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

export interface UpsertCustomExerciseInput {
  id?: string;
  name: string;
  en?: string;
  aliases?: string[];
  equipmentGroup?: EquipmentGroupKey;
  equipment?: string;
  patterns?: CatalogPatternKey[];
  role?: CatalogRole;
}

/**
 * 記錄教練在排課中使用過的自訂動作名稱（透過 db.ts 的 mutateDb 寫入 db.customExercises）。
 * - 內建動作庫已有的名稱與別名不會重複記錄
 * - 空白與占位名稱（「新動作」）略過
 * - 同一教練內不分大小寫與空白去重，保留原有器材／動作模式／別名中繼資料並更新最後使用時間與次數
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
        ...existing,
        id: existing.id ?? newId("cex"),
        coachId,
        name,
        lastUsedAt: nowIso,
        count: (existing.count || 1) + 1,
      });
    } else {
      byNorm.set(nk, {
        id: newId("cex"),
        coachId,
        name,
        equipmentGroup: "other",
        role: "accessory",
        lastUsedAt: nowIso,
        count: 1,
      });
    }
  }

  const nextMine = [...byNorm.values()]
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt) || b.count - a.count)
    .slice(0, MAX_CUSTOM_PER_COACH);

  db.customExercises = [...others, ...nextMine];
  return toRecord;
}

/**
 * 新增或編輯教練的自訂動作（透過 db.ts 的 mutateDb 呼叫）。
 * 若帶入 id 則原地更新該筆；若不帶 id 且名稱未與內建庫或其他自訂衝突則新增。
 */
export function upsertCustomExercise(
  db: Database,
  coachId: string,
  input: UpsertCustomExerciseInput,
  nowIso: string = new Date().toISOString(),
): { entry: CustomExerciseEntry } | { error: string } {
  const name = (input.name ?? "").trim().slice(0, 60);
  const nk = norm(name);
  if (!name || !nk) return { error: "請填寫動作名稱" };
  if (PLACEHOLDER_NAMES.has(name)) return { error: "請輸入有效的動作名稱" };
  if (isCatalogExerciseName(name)) return { error: `「${name}」已存在於內建動作庫中` };

  const equipGroup: EquipmentGroupKey =
    input.equipmentGroup && VALID_EQUIP.has(input.equipmentGroup) ? input.equipmentGroup : "other";
  const equipment = (input.equipment ?? "").trim().slice(0, 20) || EQUIPMENT_GROUP_DEFAULT_DETAIL[equipGroup];
  const patterns: CatalogPatternKey[] = Array.isArray(input.patterns)
    ? [...new Set(input.patterns.filter((p): p is CatalogPatternKey => VALID_PATTERNS.has(p)))].slice(0, 4)
    : [];
  const role: CatalogRole = input.role === "main" ? "main" : "accessory";
  const en = (input.en ?? "").trim().slice(0, 60) || undefined;
  const aliases = Array.isArray(input.aliases)
    ? [...new Set(input.aliases.map((a) => a.trim().slice(0, 40)).filter((a) => a && norm(a) !== nk))].slice(0, 8)
    : undefined;

  const all = db.customExercises ? [...db.customExercises] : [];
  const others = all.filter((e) => e.coachId !== coachId);
  const mine = all.filter((e) => e.coachId === coachId);

  const targetId = input.id?.trim();
  const existingById = targetId ? mine.find((e) => e.id === targetId || `hist:${norm(e.name)}` === targetId) : undefined;
  const existingByName = mine.find((e) => norm(e.name) === nk);

  // 編輯時若改名成另一個已存在的自訂動作，擋下
  if (existingById && existingByName && existingByName !== existingById) {
    return { error: `自訂動作「${name}」已經存在` };
  }
  // 新增（非編輯歷史項）時若已有同名自訂動作，擋下
  if (!targetId && existingByName) {
    return { error: `自訂動作「${name}」已經存在` };
  }

  const prev = existingById ?? existingByName;
  const entry: CustomExerciseEntry = {
    id: prev?.id ?? newId("cex"),
    coachId,
    name,
    ...(en ? { en } : {}),
    ...(aliases && aliases.length > 0 ? { aliases } : {}),
    equipmentGroup: equipGroup,
    equipment,
    ...(patterns.length > 0 ? { patterns } : {}),
    role,
    lastUsedAt: nowIso,
    count: prev?.count ?? 1,
  };

  const nextMine = [
    entry,
    ...mine.filter((e) => e !== prev && norm(e.name) !== nk),
  ]
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt) || b.count - a.count)
    .slice(0, MAX_CUSTOM_PER_COACH);

  db.customExercises = [...others, ...nextMine];
  return { entry };
}

/** 刪除教練的單筆自訂動作（依 id 或名稱）。 */
export function deleteCustomExercise(db: Database, coachId: string, idOrName: string): boolean {
  const key = idOrName.trim();
  if (!key || !db.customExercises?.length) return false;
  const nk = norm(key);
  const before = db.customExercises.length;
  db.customExercises = db.customExercises.filter(
    (e) => !(e.coachId === coachId && (e.id === key || norm(e.name) === nk)),
  );
  return db.customExercises.length !== before;
}

/**
 * 取得這位教練所有結構化自訂動作清單（依最近使用排序），供動作庫頁與排課選擇器使用。
 * 同時回溯該教練既有課表中的歷史自訂名稱（以 `hist:...` 作為識別碼，編輯後即正式寫入 db.customExercises）。
 */
export function getCoachCustomExerciseEntries(db: Database, coachId: string): CustomExerciseEntry[] {
  const out: CustomExerciseEntry[] = [];
  const seen = new Set<string>();

  const stored = (db.customExercises ?? [])
    .filter((e) => e.coachId === coachId)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt) || b.count - a.count);

  for (const e of stored) {
    const name = e.name.trim();
    const nk = norm(name);
    if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isCatalogExerciseName(name) || seen.has(nk)) continue;
    seen.add(nk);
    const eg: EquipmentGroupKey =
      e.equipmentGroup && VALID_EQUIP.has(e.equipmentGroup) ? e.equipmentGroup : "other";
    out.push({
      ...e,
      id: e.id ?? `stored:${nk}`,
      name,
      equipmentGroup: eg,
      equipment: e.equipment?.trim() || EQUIPMENT_GROUP_DEFAULT_DETAIL[eg],
      role: e.role === "main" ? "main" : "accessory",
    });
  }

  // 補充這位教練既有課表中的歷史自訂名稱
  const studentIds = new Set(db.students.filter((s) => s.coachId === coachId).map((s) => s.id));
  if (studentIds.size > 0) {
    for (let i = db.prescriptions.length - 1; i >= 0; i--) {
      const p = db.prescriptions[i];
      if (!studentIds.has(p.studentId)) continue;
      const name = p.exercise.trim();
      const nk = norm(name);
      if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isCatalogExerciseName(name) || seen.has(nk)) continue;
      seen.add(nk);
      out.push({
        id: `hist:${nk}`,
        coachId,
        name,
        equipmentGroup: "other",
        equipment: "自訂",
        role: p.isMain ? "main" : "accessory",
        lastUsedAt: "",
        count: 1,
      });
      if (out.length >= MAX_CUSTOM_PER_COACH) break;
    }
  }

  return out;
}

/**
 * 取得這位教練可用於排課自動完成的自訂動作名稱清單（依最近使用排序）。
 */
export function getCoachCustomExercises(db: Database, coachId: string): string[] {
  return getCoachCustomExerciseEntries(db, coachId).map((e) => e.name);
}
