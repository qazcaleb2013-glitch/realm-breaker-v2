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
  /** 此動作重量 ÷ 比賽動作重量，例如 SSB深蹲 0.90 = 約為低槓深蹲的 90% */
  ratio: number;
  /** 是否納入大項走勢 */
  track: boolean;
  /** 比例是預設猜測（教練還沒確認） */
  guess?: boolean;
  /** 預設比例的依據：study = 有對照研究；rule = 教練實務經驗值（沒有可靠研究） */
  basis?: "study" | "rule";
  /** 其他叫法（舊課表用的名字也能對到這個動作），例：SSB深蹲 的別名「安全槓深蹲」 */
  aliases?: string[];
}

const d = (
  id: string, name: string, lift: Lift, kind: ExerciseKind, ratio: number,
  opts: { track?: boolean; basis?: "study" | "rule"; aliases?: string[] } = {},
): ExerciseDef => {
  const track = opts.track ?? true;
  return { id, name, lift, kind, ratio, track, basis: opts.basis, aliases: opts.aliases, guess: kind === "variant" && !opts.basis };
};

/**
 * 預設動作庫（名稱就是教練實際排課用的名字；不用「背蹲」）。
 * 比例 = 此動作 1RM ÷ 比賽動作 1RM。
 * 「有研究」：高槓、SSB（安全槓）有對照研究的平均值；「經驗值」：教練實務常用數字，沒有可靠研究。
 * 「追蹤」關掉的動作（節奏臥推、RDL、直腿硬舉）仍然記錄，只是不進大項走勢。
 */
export function defaultLibrary(): ExerciseDef[] {
  return [
    // 蹲舉
    d("squat-low", "低槓深蹲", "squat", "competition", 1, { aliases: ["低槓"] }),
    d("squat-high", "高槓深蹲", "squat", "variant", 0.94, { basis: "study", aliases: ["高槓"] }), // 低槓約比高槓多 6–7%
    d("squat-safety", "SSB深蹲", "squat", "variant", 0.9, { basis: "study", aliases: ["安全槓深蹲", "安全槓", "SSB"] }), // 研究範圍 0.89–0.95
    // 臥推（只做握距與變化的換算；賽推是比賽動作）
    d("bench-comp", "賽推", "bench", "competition", 1, { aliases: ["比賽臥推", "比賽推"] }),
    d("bench-medium", "中距臥推", "bench", "variant", 0.95, { basis: "rule" }),
    d("bench-close", "窄距臥推", "bench", "variant", 0.92, { basis: "rule", aliases: ["窄推"] }),
    d("bench-incline", "上斜臥推", "bench", "variant", 0.82, { basis: "rule" }),
    d("bench-tempo", "節奏臥推", "bench", "variant", 0.8, { track: false, basis: "rule" }), // 不進走勢，只記錄
    // 硬舉
    d("dl-conv", "傳統硬舉", "deadlift", "competition", 1, { aliases: ["傳統"] }),
    d("dl-sumo", "相撲硬舉", "deadlift", "competition", 1, { aliases: ["相撲"] }),
    d("dl-rdl", "RDL", "deadlift", "variant", 0.7, { track: false, basis: "rule", aliases: ["羅馬尼亞硬舉", "羅馬尼亞"] }), // 不計入主項穩態，獨立記錄
    d("dl-stiff", "直腿硬舉", "deadlift", "variant", 0.65, { track: false, basis: "rule", aliases: ["直腿"] }), // 同上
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
  const names = (e: ExerciseDef) => [e.name, ...(e.aliases ?? [])].map(norm);
  const exact = lib.find((e) => names(e).includes(n));
  if (exact) return exact;
  // 寬鬆比對一：課表名稱包含某個名字（例「暫停低槓」含「低槓」），取最長的那個
  let best: { def: ExerciseDef; len: number } | null = null;
  for (const e of lib) for (const nm of names(e)) {
    if (nm.length < 2) continue;
    if (n.includes(nm) && (!best || nm.length > best.len)) best = { def: e, len: nm.length };
  }
  if (best) return best.def;
  // 寬鬆比對二：課表只寫了籠統的名字（例「深蹲」「硬舉」），被好幾個動作名稱包含。
  // 籠統的寫法指的是比賽動作本身，不能挑到最長的變化式（例「安全槓深蹲」「羅馬尼亞硬舉」），否則重量會被折算放大。
  if (n.length < 2) return null;
  const generic = lib.filter((e) => names(e).some((nm) => nm.length >= 2 && nm.includes(n)));
  return generic.find((e) => e.kind === "competition") ?? generic.sort((a, b) => a.name.length - b.name.length)[0] ?? null;
}

/** 折算成比賽動作的等效重量；不在庫或不追蹤就回 null。 */
export function toCompetitionKg(lib: ExerciseDef[], exercise: string, kg: number): { lift: Lift; kg: number; def: ExerciseDef } | null {
  const def = findDef(lib, exercise);
  if (!def || !def.track || !(def.ratio > 0)) return null;
  return { lift: def.lift, kg: Math.round((kg / def.ratio) * 100) / 100, def };
}

/** 同 toCompetitionKg，但同一個動作名稱只查一次動作庫（迴圈裡對幾千組重複換算時用；結果完全相同）。 */
export function memoCompetitionKg(lib: ExerciseDef[]): (exercise: string, kg: number) => { lift: Lift; kg: number; def: ExerciseDef } | null {
  const defs = new Map<string, ExerciseDef | null>();
  return (exercise, kg) => {
    let def = defs.get(exercise);
    if (def === undefined) { def = findDef(lib, exercise); defs.set(exercise, def); }
    if (!def || !def.track || !(def.ratio > 0)) return null;
    return { lift: def.lift, kg: Math.round((kg / def.ratio) * 100) / 100, def };
  };
}
