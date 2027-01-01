"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FlagBadge } from "@/components/flag-badge";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { Dashboard, DashAlert, LiftPanel, MetricCompare } from "@/lib/coach-dashboard";

const ACTUAL = "var(--color-chart-actual)";
const TARGET = "var(--color-chart-target)";
const GRID = "var(--color-line)";
const AXIS = { fontSize: 11, fill: "var(--color-muted)" };
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const tooltipStyle = {
  background: "var(--color-card)",
  border: "1px solid var(--color-line)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--color-ink)",
};

/**
 * 教練儀表板（對照 mockup 04-coach-student.html）：
 * 需關注訊號 -> 恢復狀態 2x2 走勢卡（方向與文字直覺明確，修正「▼ +0.7 變差」誤導）
 * -> 三項摘要列與詳細主項曲線 -> 每週訓練負荷。
 */
export function CoachDashboard({ studentId, onPlan }: { studentId: string; onPlan?: () => void }) {
  const { data, error } = useRemote(() => api<Dashboard>(`/api/coach/dashboard?studentId=${studentId}`), `dash|${studentId}`);
  if (!data) return error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={3} />;
  return (
    <div className="space-y-3">
      <Alerts alerts={data.alerts} />
      <StatusCompare data={data} />
      {data.lifts.length > 0 && <LiftQuickStrip lifts={data.lifts} />}
      {data.lifts.length > 0 ? (
        data.lifts.map((l) => <LiftCard key={l.lift} lift={l} thisWeek={data.thisWeek} />)
      ) : (
        <Card className="p-3">
          <h2 className="text-sm font-extrabold">主項推進與 RPE</h2>
          <p className="mt-1.5 text-xs text-muted">近幾週還沒有深蹲、臥推或硬舉的正式組紀錄。</p>
        </Card>
      )}
      {onPlan && data.lifts.some((l) => l.suggestion) && (
        <button type="button" onClick={onPlan} className="btn-primary min-h-[54px] w-full rounded-[16px] text-[15px] font-semibold">
          帶著這些建議去排下週課表 →
        </button>
      )}
      <LoadCard load={data.load} />
    </div>
  );
}

// ---------- 需關注訊號 ----------

function Alerts({ alerts }: { alerts: DashAlert[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!alerts.length) {
    return (
      <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] py-3">
        <div>
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">目前無需關注訊號</p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">恢復狀態、RPE 與主項推進皆在正常範圍。</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
          <span className="h-[6px] w-[6px] rounded-full bg-[var(--status-ok)]" aria-hidden="true" />
          正常
        </span>
      </div>
    );
  }
  const hasBad = alerts.some((a) => a.tone === "bad");
  const visible = expanded ? alerts : alerts.slice(0, 3);
  const hiddenCount = Math.max(0, alerts.length - visible.length);
  return (
    <div className="space-y-2 border-b border-[var(--rule)] pb-4 pt-1">
      <div className="flex items-center justify-between gap-2">
        <h2 className={`font-mono text-[11px] font-medium tracking-[0.09em] ${hasBad ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>
          需關注訊號 · {alerts.length}
        </h2>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">近 7 天評估</span>
      </div>
      <ul className="space-y-2">
        {visible.map((a, i) => (
          <li key={i} className="flex items-start gap-2.5 text-[13px] leading-snug">
            <span
              className={`mt-1.5 h-[6px] w-[6px] shrink-0 rounded-full ${
                a.tone === "bad" ? "bg-[var(--status-alert)]" : a.tone === "warn" ? "bg-[var(--status-watch)]" : "bg-[var(--status-ok)]"
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-medium text-[var(--text-primary)]">{a.title}</p>
              {a.detail && <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{a.detail}</p>}
            </div>
          </li>
        ))}
      </ul>
      {alerts.length > 3 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-h-[44px] w-full items-center justify-center border-t border-[var(--rule)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {expanded ? "收合訊號 ▴" : `展開其餘 ${hiddenCount} 項訊號 ▾`}
        </button>
      )}
    </div>
  );
}

// ---------- 恢復狀態：本週對比上週（2x2 走勢卡） ----------
function shortUnit(unit: string): string {
  if (unit === "小時") return "時";
  if (unit === "/5" || unit === "bpm") return "";
  return unit;
}

/**
 * 修正舊版「▼ +0.7 變差」正負與箭頭衝突的誤導寫法：
 * 明確以數值增減搭配「偏低 / 偏高 / 偏佳 / 改善」表達方向與意義。
 */
export function formatMetricDelta(m: MetricCompare): { text: string; cls: string; stroke: string } {
  if (m.delta === null || m.change === "unknown") {
    return { text: "資料不足", cls: "text-muted", stroke: "var(--color-muted)" };
  }
  const absFormatted = m.unit === "步" ? Math.round(Math.abs(m.delta)).toLocaleString() : String(Math.abs(m.delta));
  const signedNum = `${m.delta > 0 ? "+" : "-"}${absFormatted}`;
  const u = shortUnit(m.unit);
  const withUnit = u ? `${signedNum} ${u}` : signedNum;

  if (m.change === "same") {
    if (m.better === "none" && m.delta !== 0) {
      return { text: withUnit, cls: "text-muted", stroke: "var(--color-muted)" };
    }
    return { text: "持平", cls: "text-muted", stroke: "var(--color-muted)" };
  }
  if (m.change === "worse") {
    const dirLabel = m.delta < 0 ? "偏低" : "偏高";
    const severe =
      (m.key === "sleepHours" && m.delta <= -0.8) ||
      (m.key === "hrv" && m.delta <= -6) ||
      (m.key === "restingHr" && m.delta >= 5) ||
      ((m.key === "soreness" || m.key === "stress") && m.delta >= 1.5);
    return {
      text: `${withUnit} ${dirLabel}`,
      cls: severe ? "text-danger" : "text-warn",
      stroke: severe ? "#ef4444" : "#f59e0b",
    };
  }
  // m.change === "better"
  const goodLabel = m.delta > 0 ? "提升" : "改善";
  return { text: `${withUnit} ${goodLabel}`, cls: "text-ok", stroke: "#22c55e" };
}

function fmt(v: number | null, unit: string) {
  if (v == null) return "無";
  return unit === "步" ? Math.round(v).toLocaleString() : String(v);
}

function StatusCompare({ data }: { data: Dashboard }) {
  const [open, setOpen] = useState<MetricCompare["key"] | null>(null);
  const filled = data.metrics.filter((m) => m.thisWeek != null || m.lastWeek != null);
  const picked = filled.find((m) => m.key === open) ?? null;

  return (
    <Card className="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-extrabold">恢復狀態：本週對比上週</h2>
        <span className="text-[11px] text-muted">點選看 28 天</span>
      </div>
      {filled.length === 0 ? (
        <p className="mt-2 text-xs text-muted">最近 4 週學員沒有填寫每日狀態。</p>
      ) : (
        <>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {filled.map((m) => {
              const info = formatMetricDelta(m);
              const sel = m.key === open;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setOpen(sel ? null : m.key)}
                  aria-pressed={sel}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    sel ? "border-brand/60 bg-brand-soft/60" : "border-line bg-bg hover:border-brand/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="truncate font-semibold text-muted">{m.label}</span>
                    <span className={`shrink-0 font-bold tabular-nums ${info.cls}`}>{info.text}</span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-xl font-extrabold leading-tight tabular-nums text-ink">
                      {fmt(m.thisWeek, m.unit)}
                    </span>
                    <span className="text-[11px] font-semibold text-muted">
                      {m.unit === "小時" ? "時" : m.unit}
                    </span>
                    <span className="ml-auto text-[10px] tabular-nums text-muted">
                      上週 {fmt(m.lastWeek, m.unit)}
                    </span>
                  </div>
                  <Spark series={m.series} stroke={info.stroke} />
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

function Spark({ series, stroke }: { series: MetricCompare["series"]; stroke: string }) {
  const pts = series.slice(-14);
  if (pts.filter((p) => p.value != null).length < 2) return <div className="mt-1 h-5" />;
  return (
    <div className="mt-1 h-5" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pts} margin={{ top: 2, right: 3, bottom: 2, left: 2 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line
            type="monotone"
            dataKey="value"
            stroke={stroke}
            strokeWidth={2}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function MetricDetail({ m, thisWeek }: { m: MetricCompare; thisWeek: string }) {
  const pts = m.series.map((p) => ({ ...p, label: md(p.date) }));
  return (
    <div className="mt-2.5 rounded-xl border border-line bg-bg p-2.5">
      <p className="text-xs font-extrabold text-ink">
        {m.label}（{m.unit}）近 28 天走勢
      </p>
      <div className="mt-1.5 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tick={AXIS} domain={["auto", "auto"]} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} ${m.unit}`, m.label]} />
            <ReferenceLine
              x={md(thisWeek)}
              stroke="var(--color-muted)"
              strokeDasharray="3 3"
              label={{ value: "本週", position: "insideTopRight", fontSize: 10, fill: "var(--color-muted)" }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={ACTUAL}
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------- 三項速覽列（對照 mockup 04 三格卡片） ----------
function LiftQuickStrip({ lifts }: { lifts: LiftPanel[] }) {
  return (
    <div className="grid grid-cols-3 gap-1.5 tabular-nums">
      {lifts.slice(0, 3).map((l) => {
        const last = l.weeks[l.weeks.length - 1];
        const gap = last?.gap ?? null;
        const gapCls =
          gap === null
            ? "text-muted"
            : gap >= 1
              ? "text-danger"
              : gap >= 0.5
                ? "text-warn"
                : "text-ok";
        return (
          <div key={l.lift} className="surface rounded-xl border border-line px-2.5 py-2">
            <p className="text-[11px] font-bold text-muted">{l.label}最重</p>
            <p className="mt-0.5 text-base font-extrabold text-ink">
              {last && last.maxKg > 0 ? `${last.maxKg} kg` : "無"}
            </p>
            <p className={`mt-0.5 text-[11px] font-bold ${gapCls}`}>
              {gap === null ? "無 RPE 差" : `RPE ${gap > 0 ? `+${gap}` : gap}`}
            </p>
          </div>
        );
      })}
    </div>
  );
}

// ---------- 主項：重量走勢 + RPE 目標 vs 實際 ----------
const STATUS_TONE: Record<string, "green" | "yellow" | "red" | "none"> = {
  on_track: "green",
  room: "green",
  over: "yellow",
  fatigue: "red",
  stall: "yellow",
  no_data: "none",
};

function LiftCard({ lift, thisWeek }: { lift: LiftPanel; thisWeek: string }) {
  const pts = lift.weeks.map((w) => ({ ...w, label: md(w.weekStart) + (w.weekStart === thisWeek ? "(本週)" : "") }));
  const last = lift.weeks[lift.weeks.length - 1];
  const s = lift.suggestion;
  return (
    <Card className="p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold">{lift.label}</h2>
        <FlagBadge tone={STATUS_TONE[lift.status] ?? "none"} label={lift.statusLabel} />
      </div>

      <p className="mt-2 text-xs font-semibold text-muted">每週最重一組（kg）</p>
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 16, right: 28, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis tick={AXIS} domain={["auto", "auto"]} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} kg`, "最重一組"]} />
            <Line
              type="monotone"
              dataKey="maxKg"
              stroke={ACTUAL}
              strokeWidth={2}
              dot={{ r: 4 }}
              isAnimationActive={false}
              label={{
                position: "top",
                fontSize: 10,
                fill: "var(--color-ink)",
                formatter: (v: unknown) => (v === last?.maxKg ? `${v}` : ""),
              }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-3 text-xs font-semibold text-muted">頂組 RPE：課表目標 vs 學員回報</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={pts} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis
              tick={AXIS}
              domain={[(dataMin: number) => Math.min(4, Math.floor(dataMin)), 10]}
              ticks={[4, 5, 6, 7, 8, 9, 10]}
              width={44}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v, n) => [v ?? "無", n === "target" ? "目標 RPE" : "實際 RPE"]}
            />
            <Legend
              verticalAlign="top"
              height={22}
              iconType="plainline"
              wrapperStyle={{ fontSize: 11 }}
              formatter={(v) => (v === "target" ? "目標" : "實際")}
            />
            <Line
              type="monotone"
              dataKey="target"
              stroke={TARGET}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={{ r: 3 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rpe"
              stroke={ACTUAL}
              strokeWidth={2}
              dot={{ r: 4 }}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {last?.gap != null && (
        <p className="mt-1 text-xs">
          最近一週正式組平均 RPE 比目標
          <b className={last.gap >= 0.75 ? "text-warn" : last.gap <= -0.75 ? "text-ok" : ""}>
            {" "}
            {last.gap > 0 ? `高 ${last.gap}` : last.gap < 0 ? `低 ${Math.abs(last.gap)}` : "剛好"}
          </b>
          {last.gap >= 0.75 ? "（覺得比預期重）" : last.gap <= -0.75 ? "（比預期輕鬆）" : "（符合預期）"}
        </p>
      )}

      {s && (
        <div className="mt-2.5 rounded-lg border border-line bg-sub p-2.5">
          <p className="text-[11px] text-muted">下週推進建議（排課時由你決定）</p>
          <p className="mt-0.5 text-base font-extrabold tabular-nums">
            Top set {s.loadKg} kg × {s.reps}
            {s.targetRpe != null ? ` @${s.targetRpe}` : ""}
            <span className="ml-2 text-xs font-bold text-muted">
              {s.ratePct > 0 ? "+" : ""}
              {s.ratePct}%
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">{s.basis}</p>
        </div>
      )}
      {lift.reasons.length > 0 && (
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer">判斷依據</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {lift.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

// ---------- 每週訓練負荷 ----------
function LoadCard({ load }: { load: Dashboard["load"] }) {
  if (!load.weeks.some((w) => w.load > 0)) return null;
  const pts = load.weeks.map((w, i) => ({
    label: md(w.week) + (i === load.weeks.length - 1 ? "(本週)" : ""),
    load: w.load,
  }));
  return (
    <Card className="p-3">
      <h2 className="text-sm font-extrabold">每週訓練負荷</h2>
      <p className="mt-0.5 text-xs text-muted">
        單次 RPE × 分鐘加總。
        {load.ratio != null
          ? `本週是前 4 週平均的 ${load.ratio} 倍${load.ratio >= 1.3 ? "（上升偏快）" : load.ratio <= 0.7 ? "（明顯減量）" : ""}。`
          : ""}
      </p>
      <div className="mt-2 h-36">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS} interval="preserveStartEnd" />
            <YAxis tick={AXIS} width={44} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v, "負荷"]} cursor={{ fill: "var(--color-sub)" }} />
            {load.avg4 != null && (
              <ReferenceLine
                y={load.avg4}
                stroke={TARGET}
                strokeDasharray="4 4"
                label={{ value: "前4週平均", position: "insideTopLeft", fontSize: 10, fill: "var(--color-muted)" }}
              />
            )}
            <Bar dataKey="load" fill={ACTUAL} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
