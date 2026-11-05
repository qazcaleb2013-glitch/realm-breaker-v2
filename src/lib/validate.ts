export function isHalfStepRpe(value: number): boolean {
  if (!Number.isFinite(value) || value < 1 || value > 10) return false;
  return Math.abs(value * 2 - Math.round(value * 2)) < 1e-6;
}

export function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function readInteger(value: unknown): number | null {
  const parsed = readNumber(value);
  if (parsed === null || !Number.isInteger(parsed)) return null;
  return parsed;
}

export function scoreError(value: number | null, label: string): string | null {
  if (value === null || !Number.isInteger(value) || value < 1 || value > 5) {
    return `${label}請選 1 到 5`;
  }
  return null;
}

export const READINESS_RANGES = {
  hrvMs: { label: "睡眠 HRV", unit: "ms", min: 10, max: 250 },
  restingHrBpm: { label: "靜態心跳", unit: "bpm", min: 30, max: 120 },
  bodyweightKg: { label: "體重", unit: "kg", min: 20, max: 400 },
  sleepHours: { label: "睡眠時間", unit: "小時", min: 0, max: 24 },
  waistCm: { label: "腰圍", unit: "cm", min: 40, max: 200 },
  gripKg: { label: "握力", unit: "kg", min: 5, max: 120 },
} as const;

export type ReadinessMetricKey = keyof typeof READINESS_RANGES;

export function metricError(key: ReadinessMetricKey, value: number | null): string | null {
  const r = READINESS_RANGES[key];
  if (value === null || !Number.isFinite(value) || value < r.min || value > r.max) {
    return `${r.label}請填 ${r.min}–${r.max} ${r.unit}`;
  }
  return null;
}
