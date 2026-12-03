import type { Lift } from "@/lib/analytics";
import type { Database } from "@/lib/types";

/**
 * 動作庫：把各種變化式歸到「蹲／推／拉」三大家族，並用換算比例折回比賽動作。
 * - competition：比賽動作（比例固定 1），直接記錄、直接比較
 * - variant：變化式，重量 ÷ 比例 = 折算的比賽動作重量（只是估計，教練可調）
 * - 不在庫裡的動作 = 輔助項，不進大項走勢
 * track=false 的動作（例如節奏臥推）不納入走勢，也不換算。
 */
export type ExerciseKind = "competition" | "variant";
export interface ExerciseDef {
  id: string;
  name: string;
  lift: Lift;
  kind: ExerciseKind;
  /** 此動作重量 ÷ 比賽動作重量，例如安全槓 0.85 = 約為低槓蹲的 85% */
  ratio: number;
  /** 是否納入大項走勢 */
  track: boolean;
  /** 比例是預設猜測（教練還沒確認） */
  guess?: boolean;
  /** 預設比例的依據：study = 有對照研究；rule = 教練實務經驗值（沒有可靠研究） */
  basis?: "study" | "rule";
}

const d = (id: string, name: string, lift: Lift, kind: ExerciseKind, ratio: number, track = true, basis?: "study" | "rule"): ExerciseDef =>
  ({ id, name, lift, kind, ratio, track, basis, guess: kind === "variant" && !basis });

/**
 * 預設動作庫。比例 = 此動作 1RM ÷ 比賽動作 1RM。
 * 只有「高槓」「安全槓」有對照研究（平均值，個體差異大）；其餘是教練實務常用的經驗值，沒有可靠的研究支持，
 * 請當作起點，之後用每位學員自己的紀錄校正。
 */
export function defaultLibrary(): ExerciseDef[] {
  return [
    d("squat-low", "低槓深蹲", "squat", "competition", 1),
    d("squat-high", "高槓深蹲", "squat", "variant", 0.94, true, "study"), // 低槓約比高槓多 6–7%
    d("squat-safety", "安全槓深蹲", "squat", "variant", 0.9, true, "study"), // 研究範圍 0.89–0.95
    d("squat-zercher", "澤奇深蹲", "squat", "variant", 0.7, true, "rule"),
    d("squat-buffalo", "水牛槓深蹲", "squat", "variant", 0.92, true, "rule"),
    d("bench-comp", "比賽臥推", "bench", "competition", 1),
    d("bench-close", "窄距臥推", "bench", "variant", 0.92, true, "rule"),
    d("bench-medium", "中距臥推", "bench", "variant", 0.95, true, "rule"),
    d("bench-long-pause", "長暫停臥推", "bench", "variant", 0.92, true, "rule"),
    d("bench-incline", "上斜臥推", "bench", "variant", 0.82, true, "rule"),
    d("bench-tempo", "節奏臥推", "bench", "variant", 0.8, false, "rule"),
    d("dl-sumo", "相撲硬舉", "deadlift", "competition", 1),
    d("dl-conv", "傳統硬舉", "deadlift", "competition", 1),
    d("dl-rdl", "羅馬尼亞硬舉", "deadlift", "variant", 0.7, true, "rule"),
    d("dl-deficit-sumo", "赤字相撲硬舉", "deadlift", "variant", 0.92, true, "rule"),
    d("dl-deficit-conv", "赤字傳統硬舉", "deadlift", "variant", 0.92, true, "rule"),
  ];
}

export function libraryOf(db: Database): ExerciseDef[] {
  return db.exerciseLibrary && db.exerciseLibrary.length ? db.exerciseLibrary : defaultLibrary();
}

/** 某位學員實際用的動作庫：全體預設 + 教練替這位學員設的個別比例。 */
export function libraryFor(db: Database, studentId: string): ExerciseDef[] {
  const ov = db.students.find((s) => s.id === studentId)?.ratioOverrides ?? {};
  return libraryOf(db).map((e) => (e.kind === "variant" && ov[e.id] > 0 ? { ...e, ratio: ov[e.id], guess: false } : e));
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 依動作名稱找庫裡的定義（完全相同優先，其次互相包含，取最長名稱）。 */
export function findDef(lib: ExerciseDef[], exercise: string): ExerciseDef | null {
  const n = norm(exercise);
  const exact = lib.find((e) => norm(e.name) === n);
  if (exact) return exact;
  const hits = lib.filter((e) => n.includes(norm(e.name)) || norm(e.name).includes(n));
  return hits.sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}

/** 折算成比賽動作的等效重量；不在庫或不追蹤就回 null。 */
export function toCompetitionKg(lib: ExerciseDef[], exercise: string, kg: number): { lift: Lift; kg: number; def: ExerciseDef } | null {
  const def = findDef(lib, exercise);
  if (!def || !def.track || !(def.ratio > 0)) return null;
  return { lift: def.lift, kg: Math.round((kg / def.ratio) * 100) / 100, def };
}
