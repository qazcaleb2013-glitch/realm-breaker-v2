"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { Change, Dashboard, DashAlert, LiftPanel, MetricCompare } from "@/lib/coach-dashboard";

const ACTUAL = "var(--color-chart-actual)";
const TARGET = "var(--color-chart-target)";
const GRID = "var(--color-line)";
const AXIS = { fontSize: 11, fill: "var(--color-muted)" };
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const tooltipStyle = { background: "var(--color-card)", border: "1px solid var(--color-line)", borderRadius: 8, fontSize: 12, color: "var(--color-ink)" };

/**
 * 教練儀表板（每位學員的第一頁）：需要注意的事 → 狀態本週 vs 上週 → 每個主項的重量與 RPE（目標 vs 實際）→ 訓練負荷。
 * 全部只是呈現與提醒，不改課表。
 */
export function CoachDashboard({ studentId, onPlan }: { studentId: string; onPlan?: () => void }) {
  const { data, error } = useRemote(() => api<Dashboard>(`/api/coach/dashboard?studentId=${studentId}`), `dash|${studentId}`);
  if (!data) return error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={3} />;
  return (
    <div className="space-y-4">
      <Alerts alerts={data.alerts} />
      <StatusCompare data={data} />
      {data.lifts.length > 0 ? data.lifts.map((l) => <LiftCard key={l.lift} lift={l} thisWeek={data.thisWeek} />) : (
        <Card><h2 className="font-bold">主項推進與 RPE</h2><p className="mt-2 text-sm text-muted">近幾週還沒有深蹲／臥推／硬舉的正式組紀錄。</p></Card>
      )}
      {onPlan && data.lifts.some((l) => l.suggestion) && (
        <button onClick={onPlan} className="w-full rounded-xl bg-brand py-3 text-sm font-semibold text-white">帶著這些建議去排下週課表 →</button>
      )}
      <LoadCard load={data.load} />
    </div>
  );
}

// ---------- 需要注意 ----------
const ALERT_STYLE: Record<DashAlert["tone"], { icon: string; label: string; cls: string }> = {
  bad: { icon: "⛔", label: "優先處理", cls: "border-brand/40 bg-brand-soft" },
  warn: { icon: "⚠️", label: "留意", cls: "border-warn/40 bg-amber-50" },
  good: { icon: "✅", label: "好消息", cls: "border-ok/30 bg-green-50" },
};

function Alerts({ alerts }: { alerts: DashAlert[] }) {
  if (!alerts.length) {
    return <Card className="border-ok/30 bg-green-50"><p className="text-sm"><span aria-hidden>✅ </span><b>目前沒有需要注意的事</b>　狀態、RPE 與推進都在正常範圍。</p></Card>;
  }
  return (
    <Card>
      <h2 className="font-bold">需要注意 <span className="text-sm font-normal text-muted">{alerts.length} 項</span></h2>
      <ul className="mt-2 space-y-2">
        {alerts.map((a, i) => {
          const s = ALERT_STYLE[a.tone];
          return (
            <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${s.cls}`}>
              <div className="flex items-start gap-2">
                <span aria-hidden>{s.icon}</span>
                <div className="min-w-0">
                  <p><span className="mr-1.5 text-xs text-muted">{s.label}</span><b>{a.title}</b></p>
                  {a.detail && <p className="mt-0.5 text-xs text-muted">{a.detail}</p>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------- 狀態：本週 vs 上週 ----------
const CHANGE: Record<Change, { icon: string; label: string; cls: string }> = {
  better: { icon: "▲", label: "變好", cls: "text-ok" },
  worse: { icon: "▼", label: "變差", cls: "text-brand" },
  same: { icon: "＝", label: "持平", cls: "text-muted" },
  unknown: { icon: "·", label: "資料不足", cls: "text-muted" },
};

function fmt(v: number | null, unit: string) {
  if (v == null) return "－";
  return unit === "步" ? Math.round(v).toLocaleString() : String(v);
}

function StatusCompare({ data }: { data: Dashboard }) {
  const [open, setOpen] = useState<MetricCompare["key"] | null>(null);
  const filled = data.metrics.filter((m) => m.thisWeek != null || m.lastWeek != null);
  const picked = filled.find((m) => m.key === open) ?? null;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">狀態：本週 vs 上週</h2>
        <span className="text-xs text-muted">本週 {md(data.thisWeek)} 起（第 {data.daysIntoWeek} 天）</span>
      </div>
      {filled.length === 0 ? <p className="mt-2 text-sm text-muted">最近 4 週學員沒有填每日狀態。</p> : (
        <>
          <p className="mt-0.5 text-xs text-muted">點任一格看近 4 週每天的變化。▲ 變好／▼ 變差是依該指標「越高越好或越低越好」判斷；體重、步數只呈現不評好壞。</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {filled.map((m) => {
              const c = CHANGE[m.change];
              const sel = m.key === open;
              return (
                <button key={m.key} onClick={() => setOpen(sel ? null : m.key)} aria-pressed={sel}
                  className={`rounded-lg border p-2.5 text-left ${sel ? "border-brand bg-brand-soft" : "border-line bg-card"}`}>
                  <div className="flex items-center justify-between text-xs text-muted"><span>{m.label}</span><span>{m.unit}</span></div>
                  <div className="mt-0.5 text-xl font-bold tabular-nums">{fmt(m.thisWeek, m.unit)}</div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-muted">上週 {fmt(m.lastWeek, m.unit)}</span>
                    <span className={c.cls}>{c.icon} {m.delta != null && m.change !== "unknown" ? `${m.delta > 0 ? "+" : ""}${m.unit === "步" ? Math.round(m.delta).toLocaleString() : m.delta}` : ""} {c.label}</span>
                  </div>
                  <Spark series={m.series} />
                </button>
              );
            })}
          </div>
          {picked && <MetricDetail m={picked} thisWeek={data.thisWeek} />}
        </>
      )}
    </Card>
  );
}

function Spark({ series }: { series: MetricCompare["series"] }) {
  const pts = series.slice(-14);
  if (pts.filter((p) => p.value != null).length < 2) return <div className="mt-1 h-6" />;
  return (
    <div className="mt-1 h-6" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pts} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line type="monotone" dataKey="value" stroke="var(--color-muted)" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function MetricDetail({ m, thisWeek }: { m: MetricCompare; thisWeek: string }) {
  const pts = m.series.map((p) => ({ ...p, label: md(p.date) }));
  return (
    <div className="mt-3 rounded-lg border border-line p-2">
      <p className="text-sm font-semibold">{m.label}（{m.unit}）近 4 週</p>
      <div className="mt-1 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tick={AXIS} domain={["auto", "auto"]} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} ${m.unit}`, m.label]} />
            <ReferenceLine x={md(thisWeek)} stroke="var(--color-muted)" strokeDasharray="3 3" label={{ value: "本週", position: "insideTopRight", fontSize: 10, fill: "var(--color-muted)" }} />
            <Line type="monotone" dataKey="value" stroke={ACTUAL} strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------- 主項：重量走勢 + RPE 目標 vs 實際 ----------
const STATUS_CLS: Record<string, string> = {
  on_track: "bg-green-50 text-ok border-ok/30",
  room: "bg-green-50 text-ok border-ok/30",
  over: "bg-amber-50 text-warn border-warn/40",
  fatigue: "bg-brand-soft text-brand border-brand/40",
  stall: "bg-amber-50 text-warn border-warn/40",
  no_data: "bg-sub text-muted border-line",
};
const STATUS_ICON: Record<string, string> = { on_track: "✓", room: "↑", over: "!", fatigue: "⚠", stall: "→", no_data: "·" };

function LiftCard({ lift, thisWeek }: { lift: LiftPanel; thisWeek: string }) {
  const pts = lift.weeks.map((w) => ({ ...w, label: md(w.weekStart) + (w.weekStart === thisWeek ? "(本週)" : "") }));
  const last = lift.weeks[lift.weeks.length - 1];
  const s = lift.suggestion;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{lift.label}</h2>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_CLS[lift.status]}`}><span aria-hidden>{STATUS_ICON[lift.status]} </span>{lift.statusLabel}</span>
      </div>

      <p className="mt-2 text-xs font-semibold text-muted">每週最重一組（kg）</p>
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 16, right: 28, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis tick={AXIS} domain={["auto", "auto"]} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} kg`, "最重一組"]} />
            <Line type="monotone" dataKey="maxKg" stroke={ACTUAL} strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false}
              label={{ position: "top", fontSize: 10, fill: "var(--color-ink)", formatter: (v: unknown) => (v === last?.maxKg ? `${v}` : "") }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-3 text-xs font-semibold text-muted">頂組 RPE：課表目標 vs 學員回報</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis tick={AXIS} domain={[(dataMin: number) => Math.min(4, Math.floor(dataMin)), 10]} ticks={[4, 5, 6, 7, 8, 9, 10]} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [v ?? "－", n === "target" ? "目標 RPE" : "實際 RPE"]} />
            <Legend verticalAlign="top" height={22} iconType="plainline" wrapperStyle={{ fontSize: 11 }} formatter={(v) => (v === "target" ? "目標" : "實際")} />
            <Line type="monotone" dataKey="target" stroke={TARGET} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            <Line type="monotone" dataKey="rpe" stroke={ACTUAL} strokeWidth={2} dot={{ r: 4 }} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {last?.gap != null && (
        <p className="mt-1 text-xs">
          最近一週正式組平均 RPE 比目標
          <b className={last.gap >= 0.75 ? "text-brand" : last.gap <= -0.75 ? "text-ok" : ""}> {last.gap > 0 ? `高 ${last.gap}` : last.gap < 0 ? `低 ${Math.abs(last.gap)}` : "剛好"}</b>
          {last.gap >= 0.75 ? "（覺得比預期重）" : last.gap <= -0.75 ? "（比預期輕鬆）" : "（符合預期）"}
        </p>
      )}

      {s && (
        <div className="mt-3 rounded-lg border border-line bg-sub p-3">
          <p className="text-xs text-muted">下週推進建議（只是建議，排課時由你決定）</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums">Top set {s.loadKg} kg × {s.reps}{s.targetRpe != null ? ` @${s.targetRpe}` : ""}
            <span className="ml-2 text-sm font-normal text-muted">{s.ratePct > 0 ? "+" : ""}{s.ratePct}%</span>
          </p>
          <p className="mt-1 text-xs text-muted">{s.basis}</p>
        </div>
      )}
      {lift.reasons.length > 0 && (
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer">判斷依據</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{lift.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </details>
      )}
    </Card>
  );
}

// ---------- 訓練負荷 ----------
function LoadCard({ load }: { load: Dashboard["load"] }) {
  if (!load.weeks.some((w) => w.load > 0)) return null;
  const pts = load.weeks.map((w, i) => ({ label: md(w.week) + (i === load.weeks.length - 1 ? "(本週)" : ""), load: w.load }));
  return (
    <Card>
      <h2 className="font-bold">每週訓練負荷</h2>
      <p className="text-xs text-muted">整堂課感覺 × 分鐘的加總。{load.ratio != null ? `本週是前 4 週平均的 ${load.ratio} 倍${load.ratio >= 1.3 ? "（上升偏快）" : load.ratio <= 0.7 ? "（明顯減量）" : ""}。` : ""}</p>
      <div className="mt-2 h-36">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis tick={AXIS} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v, "負荷"]} cursor={{ fill: "var(--color-sub)" }} />
            {load.avg4 != null && <ReferenceLine y={load.avg4} stroke={TARGET} strokeDasharray="4 4" label={{ value: "前4週平均", position: "insideTopLeft", fontSize: 10, fill: "var(--color-muted)" }} />}
            <Bar dataKey="load" fill={ACTUAL} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
