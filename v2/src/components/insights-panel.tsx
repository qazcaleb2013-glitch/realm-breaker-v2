"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { RECOVERY_RULE, STEADY_RULE, TREND_LABEL, type Insights, type Trend } from "@/lib/insights";

const TREND_STYLE: Record<Trend, string> = {
  rising: "bg-green-50 text-ok",
  flat: "bg-slate-100 text-slate-700",
  dipping: "bg-brand-soft text-brand",
  unknown: "bg-bg text-muted",
};
const fmt = (n: number | null, digits = 1) => (n === null ? "－" : String(Math.round(n * 10 ** digits) / 10 ** digits));

/** 訓練穩態、恢復、體重。學員端不帶 studentId，教練端帶。 */
export function InsightsPanel({ studentId }: { studentId?: string }) {
  const { data, error } = useRemote(
    () => api<Insights>(`/api/insights${studentId ? `?studentId=${studentId}` : ""}`),
    `insights|${studentId ?? "me"}`,
  );
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);
  return (
    <div className="space-y-4">
      <Steady data={data} />
      <Recovery data={data} />
      <Weight data={data} />
    </div>
  );
}

function Steady({ data }: { data: Insights }) {
  return (
    <Card>
      <h2 className="font-bold">訓練穩態</h2>
      <p className="text-xs text-muted">近 {STEADY_RULE.windowDays} 天最佳估計 1RM 對比前 {STEADY_RULE.windowDays} 天：≥ +{STEADY_RULE.risePct}% 上升、≤ {STEADY_RULE.dipPct}% 下滑，其餘持平。</p>
      <ul className="mt-3 divide-y divide-line">
        {data.steady.map((l) => (
          <li key={l.lift} className="flex items-center justify-between py-2">
            <div>
              <b>{l.label}</b>
              {l.isPr && <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-xs font-semibold text-brand">PR</span>}
              <p className="text-xs text-muted">近期 {fmt(l.recent)} kg　前期 {fmt(l.prior)} kg{l.deltaPct !== null ? `　${l.deltaPct > 0 ? "+" : ""}${l.deltaPct}%` : ""}</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TREND_STYLE[l.trend]}`}>{TREND_LABEL[l.trend]}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Recovery({ data }: { data: Insights }) {
  const series = data.recovery.series.map((r) => ({ date: r.date.slice(5), hrv: r.hrv, rhr: r.restingHr }));
  const hasChart = series.some((r) => r.hrv !== null || r.rhr !== null);
  return (
    <Card>
      <h2 className="font-bold">恢復水平</h2>
      <p className="text-xs text-muted">近 {RECOVERY_RULE.shortDays} 天平均對比近 {RECOVERY_RULE.baseDays} 天基準。只做參考，不會自動改重量。</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {data.recovery.metrics.map((m) => (
          <div key={m.key} className={`rounded-lg p-2 ${m.flag === "watch" ? "bg-brand-soft" : "bg-bg"}`}>
            <p className="text-xs text-muted">{m.label}</p>
            <p className="text-lg font-bold">{m.key === "steps" && m.avg7 !== null ? m.avg7.toLocaleString() : fmt(m.avg7)}<span className="ml-0.5 text-xs font-normal">{m.unit}</span></p>
            <p className="text-[11px] text-muted">基準 {m.key === "steps" && m.avg28 !== null ? m.avg28.toLocaleString() : fmt(m.avg28)}</p>
            {m.flag === "watch" && <p className="mt-1 text-[11px] font-medium text-brand">留意：{m.note}</p>}
          </div>
        ))}
      </div>
      {hasChart ? (
        <div className="mt-3 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ left: -18, right: -10, top: 6 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
              <XAxis dataKey="date" fontSize={11} />
              <YAxis yAxisId="hrv" fontSize={11} domain={["auto", "auto"]} />
              <YAxis yAxisId="rhr" orientation="right" fontSize={11} domain={["auto", "auto"]} />
              <Tooltip />
              <Line yAxisId="hrv" dataKey="hrv" name="HRV (ms)" stroke="var(--color-chart-blue)" strokeWidth={2} connectNulls dot={{ r: 2 }} />
              <Line yAxisId="rhr" dataKey="rhr" name="靜態心跳 (bpm)" stroke="#c8102e" strokeWidth={2} connectNulls dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
          <p className="text-center text-[11px] text-muted"><span className="text-[var(--color-chart-blue)]">━ HRV（左軸）</span>　<span className="text-brand">━ 靜態心跳（右軸）</span></p>
        </div>
      ) : <p className="mt-3 text-sm text-muted">還沒有 HRV 或靜態心跳紀錄。在「課表」頁的「今天的狀態」填寫後，這裡會出現趨勢。</p>}
    </Card>
  );
}

function Weight({ data }: { data: Insights }) {
  const w = data.weight;
  const rows = w.series.map((p) => ({ date: p.date.slice(5), kg: p.kg }));
  return (
    <Card>
      <h2 className="font-bold">體重控制</h2>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">7 天平均</p><p className="text-lg font-bold">{fmt(w.avg7)}</p></div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">4 週變化</p><p className="text-lg font-bold">{w.change4w === null ? "－" : `${w.change4w > 0 ? "+" : ""}${w.change4w}`}</p>
          {w.weeklyRatePct !== null && <p className="text-[11px] text-muted">每週 {w.weeklyRatePct}%</p>}</div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">距目標</p><p className="text-lg font-bold">{w.toTarget === null ? "－" : `${w.toTarget > 0 ? "+" : ""}${w.toTarget}`}</p>
          <p className="text-[11px] text-muted">{w.target === null ? "教練未設目標" : `目標 ${w.target} kg`}</p></div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">腰圍</p><p className="text-lg font-bold">{fmt(w.waist.latest)}</p>
          <p className="text-[11px] text-muted">{w.waist.change4w === null ? "cm" : `4 週 ${w.waist.change4w > 0 ? "+" : ""}${w.waist.change4w} cm`}</p></div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">蛋白質（7 天均）</p><p className="text-lg font-bold">{w.intake.protein7 === null ? "－" : `${w.intake.protein7} g`}</p>
          <p className="text-[11px] text-muted">{w.intake.proteinPerKg === null ? `${w.intake.days} 天有填` : `${w.intake.proteinPerKg} g/kg`}</p></div>
        <div className="rounded-lg bg-bg p-2"><p className="text-xs text-muted">碳水（7 天均）</p><p className="text-lg font-bold">{w.intake.carbs7 === null ? "－" : `${w.intake.carbs7} g`}</p>
          <p className="text-[11px] text-muted">{w.intake.days} 天有填</p></div>
      </div>
      {rows.length > 1 ? (
        <div className="mt-3 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ left: -18, right: 8, top: 6 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
              <XAxis dataKey="date" fontSize={11} />
              <YAxis fontSize={11} domain={["auto", "auto"]} />
              <Tooltip />
              {w.target !== null && <ReferenceLine y={w.target} stroke="#c8102e" strokeDasharray="4 4" label={{ value: "目標", fontSize: 11, fill: "#c8102e" }} />}
              <Line dataKey="kg" name="體重 (kg)" stroke="var(--color-ink)" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="mt-3 text-sm text-muted">體重紀錄至少兩筆後會出現曲線。</p>}
    </Card>
  );
}


/** 排課時的恢復參考：近 7 天平均對比 28 天基準。只呈現，不判讀（偏離只標「留意」）。 */
export function RecoveryCard({ studentId }: { studentId: string }) {
  const { data } = useRemote(() => api<Insights>(`/api/insights?studentId=${studentId}`), `recovery-card|${studentId}`);
  if (!data) return null;
  const fmtVal = (n: number | null, steps: boolean) => (n === null ? "－" : steps ? n.toLocaleString() : fmt(n));
  return (
    <Card>
      <h2 className="font-bold">恢復參考</h2>
      <p className="text-xs text-muted">近 {RECOVERY_RULE.shortDays} 天平均／近 {RECOVERY_RULE.baseDays} 天基準，決定這週重量區間時參考。</p>
      <div className="mt-2 grid grid-cols-4 gap-2 text-center">
        {data.recovery.metrics.map((m) => (
          <div key={m.key} className={`rounded-lg p-2 ${m.flag === "watch" ? "bg-brand-soft" : "bg-bg"}`}>
            <p className="text-[11px] text-muted">{m.label}</p>
            <p className="text-sm font-bold">{fmtVal(m.avg7, m.key === "steps")}</p>
            <p className="text-[10px] text-muted">/ {fmtVal(m.avg28, m.key === "steps")}</p>
            {m.flag === "watch" && <p className="mt-0.5 text-[10px] font-medium text-brand">留意</p>}
          </div>
        ))}
      </div>
    </Card>
  );
}
