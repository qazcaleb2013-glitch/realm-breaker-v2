import type { Lift } from "@/lib/analytics";
import { weekStart } from "@/lib/dates";
import { libraryFor, toCompetitionKg } from "@/lib/exercise-library";
import { weekLabelOf } from "@/lib/program";
import type { Database } from "@/lib/types";
import { byId } from "@/lib/set-index";

/** 蹲／推／拉每週的「折算成比賽動作」重量。變化式依換算比例折回，不追蹤的動作不算。 */
export interface FamilyWeek {
  weekStart: string;
  label: string;
  /** 折算後這週最重的一組 */
  topKg: number;
  /** 折算後正式組平均 */
  avgKg: number;
  sets: number;
  /** 這週有多少組是由變化式折算而來 */
  convertedSets: number;
  /** 組成這週的動作（名稱） */
  sources: string[];
}
export interface FamilyTrend { lift: Lift; weeks: FamilyWeek[] }

const r2 = (n: number) => Math.round(n * 100) / 100;
const LIFTS: Lift[] = ["squat", "bench", "deadlift"];

export function liftFamilyTrend(db: Database, studentId: string): FamilyTrend[] {
  const lib = libraryFor(db, studentId);
  const acc = new Map<Lift, Map<string, { kgs: number[]; conv: number; src: Set<string> }>>();
  const rxById = byId(db.prescriptions);
  const dayById = byId(db.days);
  for (const s of db.sets) {
    // 替代動作的組不計入原動作的大項走勢
    if (s.studentId !== studentId || !s.isWorking || !(s.loadKg > 0) || s.substitute) continue;
    const rx = rxById.get(s.prescriptionId);
    const day = rx && dayById.get(rx.dayId);
    if (!rx || !day) continue;
    const c = toCompetitionKg(lib, rx.exercise, s.loadKg);
    if (!c) continue;
    const weeks = acc.get(c.lift) ?? new Map();
    const ws = weekStart(day.date);
    const w = weeks.get(ws) ?? { kgs: [], conv: 0, src: new Set<string>() };
    w.kgs.push(c.kg); w.src.add(rx.exercise);
    if (c.def.kind === "variant") w.conv += 1;
    weeks.set(ws, w); acc.set(c.lift, weeks);
  }
  return LIFTS.filter((l) => acc.has(l)).map((lift) => ({
    lift,
    weeks: [...acc.get(lift)!].sort(([a], [b]) => a.localeCompare(b)).map(([ws, v]): FamilyWeek => ({
      weekStart: ws, label: weekLabelOf(db, studentId, ws) ?? "",
      topKg: Math.max(...v.kgs), avgKg: r2(v.kgs.reduce((a, b) => a + b, 0) / v.kgs.length),
      sets: v.kgs.length, convertedSets: v.conv, sources: [...v.src],
    })),
  }));
}
