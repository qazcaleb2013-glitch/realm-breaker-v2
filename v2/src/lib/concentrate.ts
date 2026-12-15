import type { PlanItemInput } from "@/lib/plan";

/**
 * 排課頁的「降組調強度」：把一個動作的組數降下來、強度調上去。只算出新的處方，存檔前不會改課表。
 *
 * - 主項有重量區間：整個區間往上調（Top set 課調 Top 的區間，回拉照 % 跟著動），
 *   幅度用推進策略算出的 %（他自己的 RPE 表／換重量幅度）；沒有就加一個級距。
 * - 主項沒設區間、輔助項用 RPE：目標 RPE +0.5；用 RIR：少 1 下；MRS 只降組。
 * - 組數：少 drop 組，直排至少 1 組、Top set 課至少 2 組（Top＋1 組回拉）。
 * 純函式。
 */
export interface ConcentrateOptions {
  /** 少幾組 */
  drop: number;
  /** 重量區間往上調幾 %；null＝加一個級距 */
  ratePct: number | null;
  /** 這位學員這個動作的重量級距 */
  step: number;
}

export interface ConcentrateResult {
  item: PlanItemInput;
  /** 給教練看的改動，一項一句 */
  changes: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const toStep = (kg: number, step: number) => r2(Math.round(kg / step) * step);

export function concentrateItem<T extends PlanItemInput>(item: T, o: ConcentrateOptions): (ConcentrateResult & { item: T }) | null {
  const changes: string[] = [];
  const next: T = { ...item };
  const isTop = item.isMain && item.scheme === "topset";
  const minSets = isTop ? 2 : 1;
  const sets = Math.max(minSets, item.sets - Math.max(0, o.drop));
  if (sets < item.sets) {
    next.sets = sets;
    changes.push(isTop ? `總組數 ${item.sets} → ${sets}（含 Top）` : `組數 ${item.sets} → ${sets}`);
  }

  if (item.isMain && item.loadMaxKg > 0) {
    const step = o.step > 0 ? o.step : 2.5;
    const up = o.ratePct !== null && o.ratePct > 0 ? item.loadMaxKg * (o.ratePct / 100) : step;
    const delta = Math.max(step, toStep(up, step));
    next.loadMinKg = r2(item.loadMinKg + delta);
    next.loadMaxKg = r2(item.loadMaxKg + delta);
    next.plannedKg = toStep((next.loadMinKg + next.loadMaxKg) / 2, step);
    const pct = Math.round((delta / item.loadMaxKg) * 1000) / 10;
    changes.push(`${isTop ? "Top 區間" : "重量區間"} ${item.loadMinKg}～${item.loadMaxKg} → ${next.loadMinKg}～${next.loadMaxKg} kg（+${delta} kg，約 +${pct}%）`);
  } else if (item.effort === "rir" && !item.isMain) {
    const rir = item.targetRir ?? 2;
    if (rir > 0) {
      next.targetRir = rir - 1;
      next.targetRpe = 10 - (rir - 1);
      changes.push(`目標 RIR ${rir} → ${rir - 1}`);
    }
  } else if (item.effort !== "mrs" || item.isMain) {
    if (item.targetRpe > 0 && item.targetRpe < 10) {
      next.targetRpe = Math.min(10, item.targetRpe + 0.5);
      changes.push(`目標 RPE ${item.targetRpe} → ${next.targetRpe}`);
    }
  }
  if (!changes.length) return null;
  return { item: next, changes };
}
