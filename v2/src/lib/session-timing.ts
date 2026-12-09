import type { Database } from "@/lib/types";

/** 超過這麼久的間隔視為中斷（去上廁所、手機放著），不算進休息。 */
export const BREAK_SEC = 15 * 60;
/** 輔助項壓力小，組間間隔平均超過這個秒數就提醒教練（間隔含做組時間，所以抓得比休息寬）。 */
export const ACCESSORY_AVG_FLAG_SEC = 150;
/** 或任一次間隔超過這個秒數。 */
export const ACCESSORY_MAX_FLAG_SEC = 240;

export interface Timing {
  /** 第一組正式組的紀錄時間 */
  startAt: string;
  /** 最後一組的紀錄時間 */
  endAt: string;
  /** 從第一組正式組到課表完成的分鐘數 */
  minutes: number;
}

export interface RestStat {
  /** 這個動作各組之間的間隔（秒），已排除中斷 */
  gaps: number[];
  avgSec: number;
  maxSec: number;
  /** 只對輔助項：偏長時為 true（只顯示建議，由教練決定） */
  long: boolean;
}

const ms = (iso: string) => Date.parse(iso);

/** 這天從第一組正式組開始，到最後一組完成的時間。沒有正式組、或只有一組就是 null。 */
export function dayTiming(db: Database, dayId: string): Timing | null {
  const ids = new Set(db.prescriptions.filter((p) => p.dayId === dayId).map((p) => p.id));
  const sets = db.sets.filter((s) => ids.has(s.prescriptionId) && !Number.isNaN(ms(s.at)));
  const first = sets.filter((s) => s.isWorking).sort((a, b) => ms(a.at) - ms(b.at))[0];
  if (!first) return null;
  const last = sets.reduce((m, s) => (ms(s.at) > ms(m.at) ? s : m), first);
  const minutes = Math.round((ms(last.at) - ms(first.at)) / 60000);
  return last === first ? null : { startAt: first.at, endAt: last.at, minutes };
}

/** 某個動作的組間間隔。少於兩組沒有資料。輔助項會標示偏長。 */
export function restStat(db: Database, prescriptionId: string, isMain: boolean): RestStat | null {
  const times = db.sets.filter((s) => s.prescriptionId === prescriptionId).map((s) => ms(s.at)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const g = Math.round((times[i] - times[i - 1]) / 1000);
    if (g > 0 && g <= BREAK_SEC) gaps.push(g);
  }
  if (gaps.length === 0) return null;
  const avgSec = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
  const maxSec = Math.max(...gaps);
  return { gaps, avgSec, maxSec, long: !isMain && (avgSec > ACCESSORY_AVG_FLAG_SEC || maxSec > ACCESSORY_MAX_FLAG_SEC) };
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
