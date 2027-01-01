"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lift, WeekPoint } from "@/lib/analytics";

const LIFTS: [Lift, string][] = [
  ["squat", "深蹲"],
  ["bench", "臥推"],
  ["deadlift", "硬舉"],
];

const r1 = (n: number) => Math.round(n * 10) / 10;
const tooltipStyle = {
  background: "var(--surface-nav)",
  border: "1px solid var(--rule-strong)",
  borderRadius: 10,
  fontSize: 12,
  color: "var(--text-primary)",
};

/** 判斷單週是否為減載週（相較前一週估計 1RM 明顯下降 >= 8% 或噸位下降 >= 25%）。 */
function isDeloadWeek(weeks: WeekPoint[], idx: number, lift?: Lift): boolean {
  if (idx <= 0) return false;
  const prev = weeks[idx - 1];
  const cur = weeks[idx];
  if (prev.tonnageKg > 0 && cur.tonnageKg > 0 && cur.tonnageKg <= prev.tonnageKg * 0.72) return true;
  if (lift) {
    const pv = prev[lift];
    const cv = cur[lift];
    if (pv != null && cv != null && pv > 0 && cv <= pv * 0.92) return true;
  }
  return false;
}

/**
 * 估計 1RM 力量趨勢＋三項總覽細線清單（RB-16 混合方向）：
 * - 46px 輕量 Hero e1RM 大字；
 * - 極簡折線圖（深色白線＋橘點、淺色墨黑線＋橘點），零外框卡片包裹；
 * - 三項總覽 1px 細線清單（>=48px 列高，點擊切換主項）。
 */
export function E1rmCard({
  weeks,
  lift: fixed,
  recentPrLifts,
  onSelectLift,
}: {
  weeks: WeekPoint[];
  lift?: Lift;
  recentPrLifts?: Set<Lift>;
  onSelectLift?: (lift: Lift) => void;
}) {
  const recentRaw = weeks.slice(-12);
  const firstWithData = LIFTS.find(([l]) => recentRaw.some((w) => w[l] !== null))?.[0] ?? "squat";
  const activeLift: Lift = fixed ?? firstWithData;
  const activeLabel = LIFTS.find(([l]) => l === activeLift)?.[1] ?? "深蹲";

  const chartData = recentRaw.map((w, i) => ({
    label: w.label || `W${i + 1}`,
    kg: w[activeLift],
    deload: isDeloadWeek(recentRaw, i, activeLift),
  }));
  const pts = chartData.filter((x): x is { label: string; kg: number; deload: boolean } => x.kg !== null);
  const lastValidIndex = chartData.reduce((acc, item, i) => (item.kg !== null ? i : acc), -1);
  const baseline = pts[0]?.kg ?? null;
  const now = pts.at(-1)?.kg ?? null;
  const diff = pts.length >= 2 && baseline !== null && now !== null ? r1(now - baseline) : null;

  const summaries = LIFTS.map(([l, name]) => {
    const vals = recentRaw.map((w) => w[l]).filter((v): v is number => v !== null);
    const cur = vals.at(-1) ?? null;
    const delta = vals.length >= 2 ? r1(vals.at(-1)! - vals[0]) : null;
    return { lift: l, name, cur, delta, hasPr: recentPrLifts?.has(l) ?? false };
  });

  const latestWeek = recentRaw.at(-1);

  return (
    <div className="space-y-5">
      {/* Hero e1RM 大字區塊 */}
      <section className="pt-1">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="rb-kicker">
              {activeLabel} 估計 1RM · 近 {recentRaw.length} 週
            </p>
            {now !== null ? (
              <div className="mt-2 flex items-baseline">
                <span className="text-[46px] font-light leading-none tracking-[-0.04em] tabular-nums text-[var(--text-primary)]">
                  {now}
                </span>
                <span className="ml-1.5 font-mono text-[15px] text-[var(--text-muted)]">kg</span>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                這個動作尚無可推算的正式組（1 至 12 下且 RPE 非 0）。
              </p>
            )}
          </div>
          {now !== null && (
            <div className="text-right tabular-nums">
              {diff !== null && (
                <p className="font-mono text-sm font-medium text-[var(--text-primary)]">
                  {diff >= 0 ? `+${diff}` : String(diff)} kg
                </p>
              )}
              {baseline !== null && (
                <p className="mt-0.5 font-mono text-[11.5px] text-[var(--text-muted)]">基準 {baseline} kg</p>
              )}
            </div>
          )}
        </div>

        {/* 極簡折線圖（深色白線＋橘點、淺色墨黑線＋橘點） */}
        {now !== null && (
          <div className="mt-5">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke="var(--rule)" strokeOpacity={0.75} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
                    axisLine={false}
                    tickLine={false}
                    domain={[(min: number) => Math.floor(min - 4), (max: number) => Math.ceil(max + 4)]}
                    width={46}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [`${v} kg`, `${activeLabel} 估計 1RM`]}
                  />
                  {baseline !== null && (
                    <ReferenceLine
                      y={baseline}
                      stroke="var(--rule-strong)"
                      strokeDasharray="3 4"
                      label={{
                        value: `基準 ${baseline}`,
                        position: "insideTopRight",
                        fill: "var(--text-muted)",
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="kg"
                    stroke="var(--text-primary)"
                    strokeWidth={1.85}
                    connectNulls
                    isAnimationActive={false}
                    dot={(props: { cx?: number; cy?: number; index?: number; payload?: { kg: number | null; deload: boolean } }) => {
                      const { cx, cy, index, payload } = props;
                      if (cx == null || cy == null || payload?.kg == null) return <g key={`empty-${index}`} />;
                      const isLast = index === lastValidIndex;
                      return (
                        <circle
                          key={`dot-${index}`}
                          cx={cx}
                          cy={cy}
                          r={isLast ? 4.5 : 3}
                          fill={isLast ? "var(--accent)" : "var(--bg)"}
                          stroke={isLast ? "var(--accent)" : "var(--text-muted)"}
                          strokeWidth={isLast ? 0 : 1.5}
                        />
                      );
                    }}
                    activeDot={{ r: 5, fill: "var(--accent)", stroke: "var(--bg)", strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 border-b border-[var(--rule)] pb-4 text-[11.5px] text-[var(--text-muted)]">
              估計公式採實作重量與保留次數換算，RPE 0 不列入估計。
            </p>
          </div>
        )}
      </section>

      {/* 三項總覽 1px 細線清單 */}
      <section>
        <p className="rb-kicker mb-1.5">三項總覽</p>
        <div className="divide-y divide-[var(--rule)] border-b border-[var(--rule)] tabular-nums">
          {summaries.map((item) => {
            const active = item.lift === activeLift;
            return (
              <button
                key={item.lift}
                type="button"
                onClick={() => onSelectLift?.(item.lift)}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2.5 text-left transition hover:opacity-85"
              >
                <span className="flex items-center gap-2 text-[15px]">
                  <span className={active ? "font-semibold text-[var(--text-primary)]" : "font-medium text-[var(--text-secondary)]"}>
                    {item.name}
                  </span>
                  {item.hasPr && (
                    <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)]">PR</span>
                  )}
                </span>
                <span className="flex items-baseline gap-3.5 font-mono">
                  <span className="text-xs text-[var(--text-muted)]">
                    {item.delta === null ? "尚無變化" : `${item.delta >= 0 ? "+" : ""}${item.delta} kg`}
                  </span>
                  <span className="min-w-[66px] text-right text-[16px] font-medium text-[var(--text-primary)]">
                    {item.cur !== null ? `${item.cur} kg` : "無"}
                  </span>
                </span>
              </button>
            );
          })}
          {latestWeek && (
            <div className="flex min-h-[48px] items-center justify-between gap-3 py-2.5">
              <span className="text-[13.5px] text-[var(--text-muted)]">本週總噸位</span>
              <span className="font-mono text-sm text-[var(--text-primary)]">
                {Math.round(latestWeek.tonnageKg).toLocaleString()} kg · {latestWeek.workingSets} 組
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/** 每週訓練量（總噸位）極簡柱狀圖（零外框細線版）。 */
export function WeeklyVolumeCard({ weeks }: { weeks: WeekPoint[] }) {
  if (weeks.length === 0) return null;
  const recent = weeks.slice(-8);
  const chartData = recent.map((w, i) => ({
    label: w.label || `W${i + 1}`,
    tonnageKg: Math.round(w.tonnageKg),
    sets: w.workingSets,
    deload: isDeloadWeek(recent, i),
    isNow: i === recent.length - 1,
  }));
  const latest = chartData.at(-1);

  return (
    <section className="border-b border-[var(--rule)] pb-5 pt-1">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="rb-kicker">每週總噸位 (KG)</h2>
        {latest && (
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            本週 {latest.tonnageKg.toLocaleString()} kg · {latest.sets} 組
          </span>
        )}
      </div>

      <div className="mt-3 h-28">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="var(--rule)" strokeOpacity={0.65} vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10.5, fill: "var(--text-muted)" }}
              axisLine={false}
              tickLine={false}
              width={46}
              tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "var(--rule)", opacity: 0.35 }}
              formatter={(v) => [`${Number(v).toLocaleString()} kg`, "總噸位"]}
            />
            <Bar dataKey="tonnageKg" radius={[4, 4, 2, 2]} maxBarSize={24} isAnimationActive={false}>
              {chartData.map((d, idx) => (
                <Cell
                  key={idx}
                  fill={
                    d.isNow
                      ? "var(--accent)"
                      : d.deload
                        ? "var(--text-dim)"
                        : "var(--text-secondary)"
                  }
                  fillOpacity={d.isNow ? 1 : 0.45}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

/**
 * 估計 1RM 成長曲線空狀態（RB-16 混合方向極簡黑白細線版）：
 * 尚無正式組紀錄時顯示優雅虛線預覽、3 個步驟與「手動輸入既有 PR 基準」按鈕。
 */
export function E1rmEmptyCard({ onManualPr }: { onManualPr: () => void }) {
  return (
    <section className="space-y-4 border-b border-[var(--rule)] py-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="rb-kicker">估計 1RM 成長曲線</h2>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">尚無紀錄</span>
      </div>

      {/* 虛線預覽骨架圖 */}
      <div className="relative flex h-28 w-full items-center justify-center overflow-hidden rounded-[14px] border border-dashed border-[var(--border-control-strong)]">
        <svg width="290" height="60" viewBox="0 0 290 60" fill="none" className="opacity-40" aria-hidden="true">
          <path
            d="M12 46 L72 38 L132 34 L192 26 L276 14"
            stroke="var(--text-primary)"
            strokeWidth="1.75"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
          <circle cx="12" cy="46" r="3" fill="var(--text-muted)" />
          <circle cx="132" cy="34" r="3" fill="var(--text-muted)" />
          <circle cx="276" cy="14" r="4.5" fill="var(--accent)" />
        </svg>
        <span className="absolute rounded-[10px] border border-[var(--border-control)] bg-[var(--bg)]/90 px-3 py-1 text-xs font-medium text-[var(--text-primary)]">
          完成第 1 堂正式組後自動繪製
        </span>
      </div>

      {/* 3 個編號引導步驟 */}
      <ol className="divide-y divide-[var(--rule)] text-xs">
        {[
          "在「今天」記錄三項主動作的正式組與 RPE",
          "系統自動依公式推算每週估計 1RM 與新紀錄",
          "按「完成課表」即累計週次趨勢並產生週報",
        ].map((text, idx) => (
          <li key={text} className="flex items-center gap-3 py-2.5 text-[var(--text-secondary)]">
            <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
              0{idx + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={onManualPr}
        className="rb-touch-btn h-12 w-full rounded-[14px] text-sm font-medium text-[var(--text-primary)]"
      >
        手動輸入既有 PR 基準
      </button>
    </section>
  );
}
