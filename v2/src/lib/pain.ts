import { liftOf, type Lift } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import type { Database, PainArea, PainReport, PainSide } from "@/lib/types";

export const PAIN_AREAS: { key: PainArea; label: string; sided: boolean; lifts: Lift[] }[] = [
  { key: "neck", label: "頸部", sided: false, lifts: [] },
  { key: "shoulder", label: "肩膀", sided: true, lifts: ["bench"] },
  { key: "elbow", label: "手肘", sided: true, lifts: ["bench"] },
  { key: "wrist", label: "手腕", sided: true, lifts: ["bench"] },
  { key: "upperBack", label: "上背", sided: false, lifts: ["deadlift"] },
  { key: "lowerBack", label: "下背", sided: false, lifts: ["squat", "deadlift"] },
  { key: "hip", label: "髖部", sided: true, lifts: ["squat", "deadlift"] },
  { key: "knee", label: "膝蓋", sided: true, lifts: ["squat"] },
  { key: "ankle", label: "腳踝", sided: true, lifts: ["squat"] },
  { key: "other", label: "其他", sided: false, lifts: [] },
];
export const SIDE_LABEL: Record<PainSide, string> = { L: "左", R: "右", both: "兩側" };
export const areaLabel = (a: PainArea, side: PainSide | null) => `${side ? SIDE_LABEL[side] : ""}${PAIN_AREAS.find((x) => x.key === a)?.label ?? a}`;

/** 連續（或一週內）回報幾天就提醒教練。 */
export const PERSIST_DAYS = 3;
const WINDOW_DAYS = 7;

export interface PainInput { date: string; area: PainArea; side: PainSide | null; level: number; note: string }

export function parsePain(body: Record<string, unknown>, today: string): { value?: PainInput; error?: string } {
  const area = PAIN_AREAS.find((a) => a.key === body.area);
  if (!area) return { error: "請選擇部位" };
  const level = Number(body.level);
  if (!Number.isInteger(level) || level < 1 || level > 10) return { error: "程度請選 1 至 10" };
  const side = area.sided && (body.side === "L" || body.side === "R" || body.side === "both") ? body.side : null;
  if (area.sided && !side) return { error: "請選左邊、右邊或兩側" };
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) && body.date <= today ? body.date : today;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  return { value: { date, area: area.key, side, level, note } };
}

export interface PersistentPain {
  area: PainArea; side: PainSide | null; label: string;
  /** 近 7 天回報的天數 */
  days: number;
  lastDate: string; lastLevel: number; maxLevel: number;
  /** 程度是在變好、變差還是差不多（第一筆 vs 最後一筆） */
  trend: "better" | "worse" | "same";
  /** 近 7 天做過、可能和這個部位有關的主項 */
  exercises: string[];
}

/** 近 7 天同部位同側回報滿 3 天，而且最後一次在 2 天內 → 持續不適，提醒教練。 */
export function persistentPains(db: Database, studentId: string, today: string): PersistentPain[] {
  const from = addDays(today, -(WINDOW_DAYS - 1));
  const recent = (db.pains ?? []).filter((p) => p.studentId === studentId && p.date >= from && p.date <= today);
  const groups = new Map<string, PainReport[]>();
  for (const p of recent) { const k = `${p.area}|${p.side ?? ""}`; groups.set(k, [...(groups.get(k) ?? []), p]); }
  const out: PersistentPain[] = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.date.localeCompare(b.date));
    const days = new Set(rows.map((r) => r.date)).size;
    const last = rows[rows.length - 1];
    if (days < PERSIST_DAYS || last.date < addDays(today, -2)) continue;
    const first = rows[0];
    const area = PAIN_AREAS.find((a) => a.key === last.area)!;
    out.push({
      area: last.area, side: last.side, label: areaLabel(last.area, last.side), days,
      lastDate: last.date, lastLevel: last.level, maxLevel: Math.max(...rows.map((r) => r.level)),
      trend: last.level < first.level ? "better" : last.level > first.level ? "worse" : "same",
      exercises: relatedExercises(db, studentId, area.lifts, from, today),
    });
  }
  return out.sort((a, b) => b.lastLevel - a.lastLevel);
}

function relatedExercises(db: Database, studentId: string, lifts: Lift[], from: string, to: string): string[] {
  if (!lifts.length) return [];
  const names = new Set<string>();
  const rx = new Map(db.prescriptions.filter((p) => p.studentId === studentId && p.isMain).map((p) => [p.id, p]));
  for (const s of db.sets) {
    const p = rx.get(s.prescriptionId);
    const d = s.at.slice(0, 10);
    if (!p || s.studentId !== studentId || d < from || d > to) continue;
    const lift = liftOf(p.exercise);
    if (lift && lifts.includes(lift)) names.add(p.exercise);
  }
  return [...names];
}
