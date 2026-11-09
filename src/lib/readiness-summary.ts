import { formatKg } from "@/lib/labels";

/** Fields already present on today’s readiness payload. Steps is optional and only shown when the record includes it. */
export type ReadinessSummaryInput = {
  sleepHours: number;
  hrvMs: number;
  restingHrBpm: number;
  bodyweightKg: number;
  steps?: number;
};

function formatSteps(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** One-line chip: 「睡眠 7.5h · 步數 8,000 · HRV …」. Extra metrics truncate in the UI. */
export function readinessSummaryLine(readiness: ReadinessSummaryInput): string {
  const parts = [`睡眠 ${formatKg(readiness.sleepHours)}h`];
  if (typeof readiness.steps === "number" && Number.isFinite(readiness.steps)) {
    parts.push(`步數 ${formatSteps(readiness.steps)}`);
  }
  parts.push(
    `HRV ${formatKg(readiness.hrvMs)}`,
    `心跳 ${formatKg(readiness.restingHrBpm)}`,
    `體重 ${formatKg(readiness.bodyweightKg)}kg`,
  );
  return parts.join(" · ");
}
