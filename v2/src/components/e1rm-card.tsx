"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FlagBadge } from "@/components/flag-badge";
import { Card } from "@/components/shell";
import type { Lift, WeekPoint } from "@/lib/analytics";

const LIFTS: [Lift, string][] = [
  ["squat", "深蹲"],
  ["bench", "臥推"],
  ["deadlift", "硬舉"],
];

const r1 = (n: number) => Math.round(n * 10) / 10;
const tooltipStyle = {
  background: "var(--color-card)",
  border: "1px solid var(--color-line)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--color-ink)",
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
 * 整合版估計 1RM 成長曲線 + 三項 PR 總覽磚（對照 mockup 06-student-progress.html）：
 * - 移除內部重複的深蹲/臥推/硬舉切換按鈕，完全由頂部全域篩選與下方三項總覽磚連動；
 * - 統一深黑槽底、低干擾格線、#38BDF8 初始基準虛線與減載週標記、#FF5A1F 高對比主折線。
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
  const baseline = pts[0]?.kg ?? null;
  const now = pts.at(-1)?.kg ?? null;
  const diff = pts.length >= 2 && baseline !== null && now !== null ? r1(now - baseline) : null;
  const diffPct = diff !== null && baseline && baseline > 0 ? r1((diff / baseline) * 100) : null;

  // 三項各自的目前估計與區間增減
  const summaries = LIFTS.map(([l, name]) => {
    const vals = recentRaw.map((w) => w[l]).filter((v): v is number => v !== null);
    const cur = vals.at(-1) ?? null;
    const delta = vals.length >= 2 ? r1(vals.at(-1)! - vals[0]) : null;
    return { lift: l, name, cur, delta, hasPr: recentPrLifts?.has(l) ?? false };
  });

  return (
    <div className="space-y-3">
      <Card className="border-l-[3px] border-l-brand p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-muted">
              {activeLabel} 估計 1RM（近 {recentRaw.length} 週）
            </p>
            {now !== null ? (
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span className="text-3xl font-extrabold leading-none tabular-nums text-ink">
                  {now}
                  <span className="ml-1 text-sm font-bold text-muted">kg</span>
                </span>
                {diff !== null && (
                  <FlagBadge
                    tone={diff >= 0 ? "green" : "yellow"}
                    dot={false}
                    label={`${diff >= 0 ? "▲ +" : "▼ "}${Math.abs(diff)} kg${diffPct !== null ? ` (${diffPct >= 0 ? "+" : ""}${diffPct}%)` : ""}`}
                    className="px-2 py-0.5 text-[11px]"
                  />
                )}
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted">這個動作尚無可推算的正式組（1 至 12 下且 RPE 非 0）。</p>
            )}
          </div>
          {baseline !== null && (
            <span className="shrink-0 rounded-md border border-info/35 bg-info/10 px-2 py-0.5 font-mono text-[10px] font-bold text-info">
              基準 {baseline} kg
            </span>
          )}
        </div>

        {now !== null && (
          <div className="mt-2.5 rounded-xl border border-line bg-bg px-2 pb-1.5 pt-2.5">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, bottom: 0, left: -4 }}>
                  <defs>
                    <linearGradient id={`rbE1rmFill-${activeLift}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-brand)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--color-line)" strokeOpacity={0.55} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: "var(--color-muted)", fontWeight: 700 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "var(--color-muted)" }}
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
                      stroke="#38bdf8"
                      strokeDasharray="4 4"
                      strokeOpacity={0.8}
                      label={{
                        value: `初始基準 ${baseline}`,
                        position: "insideTopRight",
                        fill: "#38bdf8",
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="kg"
                    stroke="var(--color-brand)"
                    strokeWidth={2.6}
                    fill={`url(#rbE1rmFill-${activeLift})`}
                    connectNulls
                    isAnimationActive={false}
                    dot={(props: { cx?: number; cy?: number; index?: number; payload?: { kg: number | null; deload: boolean } }) => {
                      const { cx, cy, index, payload } = props;
                      if (cx == null || cy == null || payload?.kg == null) return <g key={`empty-${index}`} />;
                      const isLast = index === chartData.length - 1;
                      const isDeload = payload.deload;
                      return (
                        <circle
                          key={`dot-${index}`}
                          cx={cx}
                          cy={cy}
                          r={isLast ? 5 : 3.5}
                          fill={isLast ? "var(--color-brand)" : "var(--color-bg)"}
                          stroke={isLast ? "var(--color-ink)" : isDeload ? "#38bdf8" : "var(--color-brand)"}
                          strokeWidth={2}
                        />
                      );
                    }}
                    activeDot={{ r: 5.5, fill: "var(--color-brand)", stroke: "var(--color-ink)", strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-muted">
              <span>公式：重量 × (1 + (次數 + 保留次數) / 30)，RPE 0 不列入估計</span>
              {chartData.some((d) => d.deload) && <span className="font-bold text-info">● 藍色節點為減載週</span>}
            </div>
          </div>
        )}
      </Card>

      {/* 三項總覽與快速切換磚 */}
      <div className="grid grid-cols-3 gap-2 tabular-nums">
        {summaries.map((item) => {
          const active = item.lift === activeLift;
          return (
            <button
              key={item.lift}
              type="button"
              onClick={() => onSelectLift?.(item.lift)}
              className={`rounded-xl border px-2.5 py-2 text-left transition ${
                active
                  ? "border-brand/60 bg-sub"
                  : "border-line bg-card hover:border-brand/40"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-muted">{item.name}</span>
                {item.hasPr && <span className="text-[9.5px] font-extrabold text-ok">PR</span>}
              </div>
              <p className="mt-0.5 text-base font-extrabold leading-tight text-ink">
                {item.cur !== null ? item.cur : "無"}
              </p>
              <p
                className={`mt-0.5 text-[10.5px] font-bold ${
                  item.delta === null ? "text-muted" : item.delta >= 0 ? "text-ok" : "text-warn"
                }`}
              >
                {item.delta === null ? "尚無變化" : `${item.delta >= 0 ? "+" : ""}${item.delta} kg`}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 每週訓練量（總噸位）柱狀圖（對照 mockup 06-student-progress.html）。 */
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
    <Card className="p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-extrabold text-ink">每週總噸位 (kg)</h2>
          {latest && (
            <span className="text-[11px] font-semibold tabular-nums text-muted">
              本週 {latest.tonnageKg.toLocaleString()} kg
            </span>
          )}
        </div>
        {latest && (
          <span className="rounded-full border border-line bg-sub px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-muted">
            {latest.sets} 組正式組
          </span>
        )}
      </div>

      <div className="mt-2.5 rounded-xl border border-line bg-bg px-2 pb-1 pt-2">
        <div className="h-28">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
              <CartesianGrid stroke="var(--color-line)" strokeOpacity={0.45} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "var(--color-muted)", fontWeight: 700 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "var(--color-muted)" }}
                axisLine={false}
                tickLine={false}
                width={46}
                tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "var(--color-sub)", opacity: 0.5 }}
                formatter={(v) => [`${Number(v).toLocaleString()} kg`, "總噸位"]}
              />
              <Bar dataKey="tonnageKg" radius={[4, 4, 2, 2]} maxBarSize={28} isAnimationActive={false}>
                {chartData.map((d, idx) => (
                  <Cell
                    key={idx}
                    fill={
                      d.isNow
                        ? "var(--color-brand)"
                        : d.deload
                          ? "rgba(56, 189, 248, 0.45)"
                          : "var(--color-line)"
                    }
                    stroke={d.deload && !d.isNow ? "#38bdf8" : "none"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Card>
  );
}

/**
 * 估計 1RM 成長曲線空狀態卡片（忠實對照 mockup 15-empty-states.html 下半部）：
 * 尚無正式組紀錄時顯示虛線圖表骨架、3 個編號引導步驟與「手動輸入既有 PR 基準」按鈕。
 */
export function E1rmEmptyCard({ onManualPr }: { onManualPr: () => void }) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-ink">估計 1RM 成長曲線</h2>
        <span className="rounded-full border border-line bg-sub px-2 py-0.5 text-[10.5px] font-bold text-muted">
          尚無紀錄
        </span>
      </div>

      {/* 虛線預覽骨架圖 */}
      <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-bg">
        <svg width="290" height="60" viewBox="0 0 290 60" fill="none" className="opacity-35" aria-hidden="true">
          <path
            d="M12 46 L72 38 L132 34 L192 26 L276 14"
            stroke="var(--color-brand)"
            strokeWidth="2.5"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <circle cx="12" cy="46" r="4" fill="var(--color-brand)" />
          <circle cx="132" cy="34" r="4" fill="var(--color-brand)" />
          <circle cx="276" cy="14" r="4" fill="var(--color-brand)" />
        </svg>
        <span className="absolute rounded-full border border-line bg-card/90 px-3 py-1 text-xs font-bold text-ink">
          完成第 1 堂正式組後自動繪製
        </span>
      </div>

      {/* 3 個編號引導步驟 */}
      <ol className="space-y-1.5 text-xs">
        {[
          "在「今天」記錄三項主動作的正式組與 RPE",
          "系統自動依公式推算每週估計 1RM 與新紀錄",
          "按「完成課表」即累計週次趨勢並產生週報",
        ].map((text, idx) => (
          <li
            key={text}
            className="flex items-center gap-2.5 rounded-lg border border-line bg-bg px-3 py-2 text-ink/90"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-extrabold text-brand">
              {idx + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={onManualPr}
        className="flex min-h-10 w-full items-center justify-center rounded-xl border border-line bg-sub text-xs font-extrabold text-ink hover:border-brand/50"
      >
        手動輸入既有 PR 基準
      </button>
    </Card>
  );
}
