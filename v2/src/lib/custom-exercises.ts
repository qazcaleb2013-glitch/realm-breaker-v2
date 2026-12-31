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

/**
 * 先前曾出現在內建動作庫、但精簡後移除的舊名稱集合：
 * 若既有學員歷史課表已儲存這些名稱，不應在回溯或儲存課表時被自動誤記為新的自訂動作；
 * 但教練仍可在「動作庫」頁主動新增自訂動作。
 */
const LEGACY_KNOWN_NAMES = new Set(
  [
    "背蹲", "槓鈴深蹲", "槓鈴臥推", "平板臥推", "臥推", "硬舉",
    "護槓深蹲", "針式深蹲", "澤奇深蹲", "Zercher 深蹲", "無腰帶深蹲", "過頭深蹲", "半程深蹲",
    "護槓臥推", "針式臥推", "木板臥推", "反握臥推", "下斜臥推", "高台硬舉", "區塊拉",
    "抓舉寬握硬舉", "無腰帶硬舉", "節奏硬舉", "槓鈴臀橋", "爆發上膊", "瞬發上膊",
    "坐姿槓鈴肩推", "借力推舉", "Z 字坐姿肩推", "地板坐姿肩推", "地雷管單臂推舉",
    "反握槓鈴划船", "梅多斯單臂划船", "地雷管單臂划船", "反握槓鈴彎舉", "JM 臥推",
    "槓鈴直立划船", "地雷管核心旋轉", "槓鈴站姿提踵",
    "水平坐姿腿推", "鐘擺深蹲", "腰帶深蹲", "V 型深蹲機", "單腿腿推", "反向背屈伸",
    "機械後踢臀", "機械臀部後踢", "上斜機械胸推", "下斜機械胸推", "內收軌道胸推機", "坐姿收攏胸推機",
    "坐姿機械撐體", "高位機械划船", "低位機械划船", "機械背闊下拉", "插片機械下拉",
    "機械仰臥上拉", "機械上拉", "機械側平舉", "機械聳肩", "機械三頭伸展", "機械捲腹",
    "機械軀幹旋轉", "站姿單腿彎舉", "站姿單腿後彎舉", "腿推機提踵",
    "反握滑輪下拉", "單臂坐姿背闊下拉", "單臂坐姿下拉", "寬距坐姿划船", "高位單臂繩索划船",
    "繩索交叉後三角飛鳥", "高位繩索下夾胸", "低位繩索上夾胸", "站姿繩索推胸",
    "背後繩索側平舉", "繩索前平舉", "繩索 Y 字上舉", "繩索直立划船", "繩索肩外旋",
    "單臂繩索三頭下壓", "繩索交叉三頭伸展", "貝葉斯繩索彎舉", "Bayesian 滑輪彎舉",
    "繩索錘式彎舉", "繩索鎚式彎舉", "高位雙臂繩索彎舉", "繩索跨下後拉", "滑輪髖伸前推",
    "繩索羅馬尼亞硬舉", "繩索後踢臀", "滑輪臀部後踢", "繩索側抬腿髖外展", "繩索髖內收",
    "帕洛夫抗旋轉推舉", "Pallof 抗旋轉推", "繩索高位砍柴", "滑輪高到低轉體", "繩索低位上砍", "滑輪低到高轉體",
    "雙啞鈴前蹲", "啞鈴相撲深蹲", "啞鈴哥薩克蹲", "啞鈴直腿硬舉", "啞鈴分腳站姿硬舉", "啞鈴錯步 RDL",
    "啞鈴下斜臥推", "對握啞鈴臥推", "啞鈴地板臥推", "啞鈴仰臥上拉", "啞鈴過頭上拉",
    "阿諾推舉", "阿諾肩推", "俯身雙手啞鈴划船", "克羅克划船", "Kroc 划船",
    "斜板胸靠後三角飛鳥", "坐姿啞鈴側平舉", "傾斜單臂啞鈴側平舉", "啞鈴前平舉",
    "斜板啞鈴 YTW 舉", "啞鈴聳肩", "斜板啞鈴彎舉", "蜘蛛彎舉", "集中彎舉",
    "佐特曼彎舉", "Zottman 彎舉", "單臂啞鈴頸後伸展", "單臂啞鈴過頭三頭伸展",
    "啞鈴仰臥臂屈伸", "啞鈴仰臥三頭伸展", "啞鈴俯身三頭後伸", "啞鈴三頭後踢",
    "手提箱行走", "啞鈴單腳提踵",
    "單臂壺鈴擺盪", "壺鈴硬舉", "壺鈴上搏", "壺鈴抓舉", "雙壺鈴前蹲",
    "壺鈴保加利亞分腿蹲", "壺鈴架式弓步蹲", "壺鈴單臂肩推", "壺鈴上搏推舉",
    "壺鈴倒立肩推", "壺鈴壺底朝上肩推", "壺鈴地板臥推", "壺鈴猩猩划船", "壺鈴單臂划船",
    "壺鈴繞頭", "壺鈴土耳其起立", "壺鈴風車", "壺鈴前架行走", "壺鈴架式行走",
    "壺鈴過頭負重走", "壺鈴過頭行走",
    "安全槓暫停深蹲", "SSB 暫停深蹲", "安全槓箱蹲", "SSB 箱蹲", "安全槓手扶分腿蹲", "SSB 手扶分腿蹲",
    "安全槓早安運動", "SSB 早安", "弓型槓深蹲", "六角槓羅馬尼亞硬舉", "六角槓農夫走路",
    "瑞士槓臥推", "弓型槓臥推", "史密斯墊高深蹲", "史密斯保加利亞分腿蹲", "史密斯羅馬尼亞硬舉",
    "史密斯上斜臥推", "史密斯坐姿肩推", "史密斯俯身划船", "史密斯站姿提踵",
    "對握引體向上", "赤字伏地挺身", "鑽石伏地挺身", "折體倒立推", "派克伏地挺身",
    "靠牆倒立撐", "單腳手槍深蹲", "西斯深蹲", "北歐腿後彎舉", "北歐腿後下放", "單腳臀橋",
    "鳥狗式", "空心支撐", "Hollow 核心支撐", "懸吊抬膝", "哥本哈根內收棒式", "龍旗",
    "彈力帶面拉", "彈力帶三頭下壓", "彈力帶帕洛夫抗旋轉", "彈力帶 Pallof 抗旋轉推",
    "彈力帶早安運動", "彈力帶早安", "彈力帶螃蟹走", "彈力帶蚌殼式", "彈力帶肩外旋",
    "雪橇推", "倒退拉雪橇",
  ].map(norm),
);

const isAutoIgnoredExercise = (name: string) =>
  isCatalogExerciseName(name) || LEGACY_KNOWN_NAMES.has(norm(name));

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
    if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isAutoIgnoredExercise(name) || seenBatch.has(nk)) continue;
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
      if (!name || !nk || PLACEHOLDER_NAMES.has(name) || isAutoIgnoredExercise(name) || seen.has(nk)) continue;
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
