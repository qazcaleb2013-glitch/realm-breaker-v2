/**
 * 離線紀錄：沒網路時，組紀錄先存在手機（localStorage），有網路再依序上傳。
 * 這裡只放純函式與 localStorage 讀寫，方便測試；同步流程在 student-board。
 */
import type { SetLog } from "@/lib/domain";
import type { TodayPayload } from "@/lib/session-view";

export interface SetLogBody {
  prescriptionId: string;
  setNo: number;
  isWorkingSet: boolean;
  loadKg: number;
  reps: number;
  rpe: number;
  qualityOk: boolean | null;
  note: string;
}

export interface PendingSet extends SetLogBody {
  /** 本機產生的 id，畫面上以 pending- 開頭 */
  localId: string;
  studentId: string;
  /** 實際做完的時間（不是同步的時間） */
  completedAt: string;
}

export const PENDING_PREFIX = "pending-";
const QUEUE_KEY = "stl-pending-sets";
const CACHE_KEY = "stl-today-cache";

export function isPendingId(id: string): boolean {
  return id.startsWith(PENDING_PREFIX);
}

/** fetch 在斷網時丟 TypeError；伺服器回錯誤時 api() 丟一般 Error。 */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

/** 伺服器說「已經記錄過了」，代表先前那次其實有送到，可以視為成功。 */
export function isAlreadyLogged(error: unknown): boolean {
  return error instanceof Error && error.message.includes("已經記錄過了");
}

/** 把尚未同步的組，疊加到畫面上的今日課表（不重算規則，只顯示與推進組號）。 */
export function applyPendingSets(payload: TodayPayload, pending: PendingSet[]): TodayPayload {
  const mine = pending.filter((item) => item.studentId === payload.student.id);
  if (mine.length === 0) return payload;
  return {
    ...payload,
    lifts: payload.lifts.map((lift) => {
      const extra = mine.filter((item) => item.prescriptionId === lift.prescription.id);
      if (extra.length === 0) return lift;
      const pendingLogs: SetLog[] = extra.map((item) => ({
        id: PENDING_PREFIX + item.localId,
        prescriptionId: item.prescriptionId,
        studentId: item.studentId,
        setNo: item.setNo,
        isWorkingSet: item.isWorkingSet,
        loadKg: item.loadKg,
        reps: item.reps,
        rpe: item.rpe,
        qualityOk: item.qualityOk,
        note: item.note,
        completedAt: item.completedAt,
      }));
      const known = new Set(lift.sets.map((set) => set.setNo));
      const sets = [...lift.sets, ...pendingLogs.filter((set) => !known.has(set.setNo))].sort(
        (a, b) => a.setNo - b.setNo,
      );
      const last = sets[sets.length - 1];
      const setNo = sets.reduce((max, set) => Math.max(max, set.setNo), 0) + 1;
      return {
        ...lift,
        sets,
        nextSet: {
          ...lift.nextSet,
          setNo,
          loadKg: last.loadKg,
          reps: last.reps,
          isWorkingSet: last.isWorkingSet,
          isExtra: setNo > lift.prescription.defaultSets,
        },
      };
    }),
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 私密模式或空間不足：只能放在記憶體裡 */
  }
}

export function loadQueue(): PendingSet[] {
  const value = readJson<unknown>(QUEUE_KEY, []);
  return Array.isArray(value) ? (value as PendingSet[]) : [];
}

export function saveQueue(queue: PendingSet[]) {
  writeJson(QUEUE_KEY, queue);
}

/** 復原還沒送到伺服器的一組。 */
export function dropPending(queue: PendingSet[], localId: string): PendingSet[] {
  return queue.filter((item) => item.localId !== localId);
}

export function loadCachedToday(): TodayPayload | null {
  return readJson<TodayPayload | null>(CACHE_KEY, null);
}

export function saveCachedToday(payload: TodayPayload) {
  writeJson(CACHE_KEY, payload);
}

export function newLocalId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}
