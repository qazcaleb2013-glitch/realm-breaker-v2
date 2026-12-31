import { e1rm as genericE1rm, liftOf, type Lift } from "@/lib/analytics";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import type { Database, Student } from "@/lib/types";

/**
 * 個人 RPE 表：每位學員、深蹲／臥推／硬舉各一張「次數 × RPE → %1RM」。
 * 教練端和學員端用同一張表：建議重量、今日 1RM、e1RM 走勢都從這張表算。
 * 教練沒存過的項目，用起點曲線（RPE 10 做 5 下 = 幾 %）算出預設表。
 */

export type TableLift = Lift;
export const TABLE_LIFTS: TableLift[] = ["squat", "bench", "deadlift"];
export const TABLE_REPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const TABLE_RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
/** [次數 1..10][RPE 6, 6.5 … 10] → %1RM（0–1） */
export type RpeGrid = number[][];

/** 三項各自的起點：RPE 10 做 5 下 = 1RM 的幾 %（越高 = 同樣 % 做得越多下）。 */
export const LIFT_PRIOR_P5: Record<TableLift, number> = { squat: 0.857, bench: 0.87, deadlift: 0.84 };
export const PRIOR_P5_MIN = 0.8;
export const PRIOR_P5_MAX = 0.92;
/** 由「5 下 @RPE10 的 %」換成曲線：%1RM = 1 ÷ (1 + n / k)，k = 5p ÷ (1 − p)，n = 次數 + (10 − RPE)。 */
export const priorPct = (p5: number, n: number) => (n <= 1 ? 1 : 1 / (1 + n / ((5 * p5) / (1 - p5))));

/** 一格最低、最高可以設多少 %（擋掉打錯字） */
export const CELL_MIN = 0.4;
export const CELL_MAX = 1;
/** 相鄰格子至少差多少：次數多一下或 RPE 低半級，% 一定要比較低 */
const GAP = 0.002;

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function defaultGrid(p5: number): RpeGrid {
  return TABLE_REPS.map((reps) => TABLE_RPES.map((rpe) => r3(priorPct(p5, reps + 10 - rpe))));
}

/** 讓表格合理：1 下 @10 = 100%，次數越多 % 越低，RPE 越低 % 越低。 */
export function monotoneGrid(grid: RpeGrid): RpeGrid {
  const g = grid.map((row) => row.map((v) => Math.min(CELL_MAX, Math.max(CELL_MIN, v))));
  const last = TABLE_RPES.length - 1;
  g[0][last] = 1;
  for (let r = 0; r < g.length; r++) {
    for (let c = last; c >= 0; c--) {
      if (c < last) g[r][c] = Math.min(g[r][c], g[r][c + 1] - GAP);
      if (r > 0) g[r][c] = Math.min(g[r][c], g[r - 1][c] - GAP);
    }
  }
  return g.map((row) => row.map((v) => r3(Math.max(0.3, v))));
}

/** 教練送來或存著的表：格式不對回傳 null。 */
export function normalizeGrid(raw: unknown): RpeGrid | null {
  if (!Array.isArray(raw) || raw.length !== TABLE_REPS.length) return null;
  const out: RpeGrid = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== TABLE_RPES.length) return null;
    const nums = row.map(Number);
    if (nums.some((v) => !Number.isFinite(v) || v < CELL_MIN || v > CELL_MAX)) return null;
    out.push(nums);
  }
  return monotoneGrid(out);
}

/** 這一項的起點設定（教練替學員調過就用教練的）。 */
export function priorP5For(student: Pick<Student, "rpePriors"> | null | undefined, lift: TableLift): { p5: number; source: "default" | "coach" } {
  const set = student?.rpePriors?.[lift];
  return typeof set === "number" && set >= PRIOR_P5_MIN && set <= PRIOR_P5_MAX ? { p5: set, source: "coach" } : { p5: LIFT_PRIOR_P5[lift], source: "default" };
}

/** 這位學員這一項現在用的表：教練存過就用存的，沒有就用起點曲線的預設表。 */
export function tableFor(student: Pick<Student, "rpePriors" | "rpeTables"> | null | undefined, lift: TableLift): { grid: RpeGrid; source: "default" | "coach"; updatedAt: string | null } {
  const stored = student?.rpeTables?.[lift];
  const grid = stored ? normalizeGrid(stored.grid) : null;
  if (grid) return { grid, source: "coach", updatedAt: stored?.updatedAt ?? null };
  return { grid: defaultGrid(priorP5For(student, lift).p5), source: "default", updatedAt: null };
}

/** 查表（次數 1–10、RPE 6–10，中間值線性內插）。超出範圍回傳 null。 */
export function gridPct(grid: RpeGrid, reps: number, rpe: number): number | null {
  if (!(reps >= 1 && reps <= 10 && rpe >= 6 && rpe <= 10)) return null;
  const ri = reps - 1, ci = (rpe - 6) * 2;
  const r0 = Math.floor(ri), r1 = Math.ceil(ri), c0 = Math.floor(ci), c1 = Math.ceil(ci);
  const at = (r: number, c: number) => grid[r][c];
  const top = at(r0, c0) + (at(r0, c1) - at(r0, c0)) * (ci - c0);
  const bot = at(r1, c0) + (at(r1, c1) - at(r1, c0)) * (ci - c0);
  return top + (bot - top) * (ri - r0);
}

/** 用個人表估 1RM。 */
export function e1rmByTable(grid: RpeGrid, kg: number, reps: number, rpe: number): number | null {
  const p = gridPct(grid, reps, rpe);
  return kg > 0 && p ? kg / p : null;
}

/** 用個人表反推：1RM 下，目標次數／RPE 該用多少公斤，取到學員的級距。 */
export function loadByTable(grid: RpeGrid, oneRm: number, reps: number, rpe: number, step: number): number | null {
  const p = gridPct(grid, reps, rpe);
  if (!p || !(oneRm > 0)) return null;
  return Math.round((oneRm * p) / step) * step;
}

/**
 * 整個系統統一的 e1RM：深蹲／臥推／硬舉（含依動作庫折回的變化式）用這位學員的個人表，
 * 輔助項、或次數／RPE 超出表格範圍時，退回通用公式。
 */
export function studentE1rm(db: Database, studentId: string) {
  const student = db.students.find((s) => s.id === studentId);
  const grids = new Map(TABLE_LIFTS.map((l) => [l, tableFor(student, l).grid]));
  const lib = libraryFor(db, studentId);
  /** exercise：動作名稱；回傳換成比賽動作的 e1RM（輔助項就是這個動作本身的）。RPE 為 0（低於 4 / 極輕鬆）不推算 e1RM。 */
  const forExercise = (exercise: string, kg: number, reps: number, rpe: number): { lift: TableLift | null; e1rm: number | null } => {
    const conv = toCompetitionKg(lib, exercise, kg);
    const lift = (conv?.lift ?? liftOf(exercise)) as TableLift | null;
    if (!(rpe > 0)) return { lift, e1rm: null };
    const compKg = conv ? conv.kg : kg;
    return { lift, e1rm: lift ? byLift(lift, compKg, reps, rpe) : genericE1rm(kg, reps, rpe) };
  };
  /** 已經換成比賽動作公斤數時用。RPE 為 0（低於 4 / 極輕鬆）回傳 null。 */
  const byLift = (lift: TableLift, kg: number, reps: number, rpe: number): number | null => {
    if (!(rpe > 0)) return null;
    const grid = grids.get(lift);
    const est = grid ? e1rmByTable(grid, kg, reps, rpe) : null;
    return est !== null ? Math.round(est * 10) / 10 : genericE1rm(kg, reps, rpe);
  };
  return { forExercise, byLift };
}
