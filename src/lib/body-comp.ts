/**
 * 體組成／負荷：體重、腰圍、前一天步數。
 * 數字來自晨間監測與健康紀錄的同一筆 readiness，不另外存一份。
 * `steps` 記在打卡日上，意義是「前一天走到的步數」。
 */
import { daysUntil } from "@/lib/calendar/competitions";
import { addDays } from "@/lib/date-utils";
import type { Database, ReadinessEntry } from "@/lib/domain";
import { todayInTaipei } from "@/lib/labels";

export interface BodyPoint {
  /** 晨間監測／健康紀錄的日期 */
  date: string;
  bodyweightKg: number | null;
  waistCm: number | null;
  /** 前一天步數 */
  previousDaySteps: number | null;
  /** 這些步數實際屬於哪一天 */
  stepDate: string;
}

export interface BodyDelta {
  bodyweightKg: number | null;
  waistCm: number | null;
  previousDaySteps: number | null;
}

export interface BodyMeet {
  date: string;
  name: string;
  daysLeft: number;
}

export interface BodyCompPayload {
  today: string;
  points: BodyPoint[];
  latest: BodyPoint | null;
  /** 這段紀錄的頭尾差。只有一筆時是 null。 */
  delta: BodyDelta;
  meets: BodyMeet[];
}

const num = (value: number | null | undefined) => (typeof value === "number" ? value : null);

function pointFrom(entry: ReadinessEntry): BodyPoint | null {
  const bodyweightKg = num(entry.bodyweightKg);
  const waistCm = num(entry.waistCm);
  const previousDaySteps = num(entry.steps);
  if (bodyweightKg == null && waistCm == null && previousDaySteps == null) return null;
  return {
    date: entry.date,
    bodyweightKg,
    waistCm,
    previousDaySteps,
    stepDate: addDays(entry.date, -1),
  };
}

function deltaOf(points: BodyPoint[], key: "bodyweightKg" | "waistCm" | "previousDaySteps"): number | null {
  const series = points.map((point) => point[key]).filter((value): value is number => value != null);
  if (series.length < 2) return null;
  return Math.round((series[series.length - 1] - series[0]) * 10) / 10;
}

export function buildBodyComp(db: Database, studentId: string, today = todayInTaipei()): BodyCompPayload {
  const points = db.readiness
    .filter((entry) => entry.studentId === studentId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(pointFrom)
    .filter((point): point is BodyPoint => point != null);

  return {
    today,
    points,
    latest: points.at(-1) ?? null,
    delta: {
      bodyweightKg: deltaOf(points, "bodyweightKg"),
      waistCm: deltaOf(points, "waistCm"),
      previousDaySteps: deltaOf(points, "previousDaySteps"),
    },
    meets: (db.competitions ?? [])
      .filter((meet) => meet.studentId === studentId)
      .map((meet) => ({ date: meet.date, name: meet.name, daysLeft: daysUntil(meet.date, today) }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
