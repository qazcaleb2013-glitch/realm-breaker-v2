"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import type { MainLift } from "@/lib/domain";
import { MEDICAL_DISCLAIMER, formatKg } from "@/lib/labels";
import { LIFT_LABEL, MAIN_LIFTS, TREND_LABEL, type Trend } from "@/lib/progress/analytics";
import type { ProgressPayload } from "@/lib/progress/payload";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

const TONNAGE_COLOR = "var(--chart-1)";
const RPE_COLOR = "var(--chart-3)";
const GRID_COLOR = "var(--border)";
const LIFT_COLOR: Record<MainLift, string> = {
  squat: "var(--brand)",
  bench: "var(--done)",
  deadlift: "#d4d4d8",
};
const TREND_COLOR: Record<Trend, string> = {
  rising: "text-success",
  flat: "text-muted-foreground",
  dipping: "text-destructive",
  unknown: "text-muted-foreground",
};
const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

function md(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}`;
}

function kg(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `${formatKg(value)} kg`;
}

function Section({
  title,
  hint,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(defaultOpen);
  return (
    <section className="glass-card overflow-hidden lg:col-span-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen((v) => !v);
        }}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-white/[0.05] sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold tracking-tight">{title}</span>
          {summary ? <span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary}</span> : null}
        </span>
        <svg
          viewBox="0 0 20 20"
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
          aria-hidden
        >
          <path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div
        className="grid transition-[grid-template-rows] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className="px-4 pb-4 transition-[opacity,transform] duration-[360ms] ease-[cubic-bezier(0.32,0.72,0,1)] sm:px-5"
            style={{ opacity: open ? 1 : 0, transform: open ? "translateY(0)" : "translateY(-6px)" }}
          >
            {hint ? <p className="mb-3 text-xs leading-5 text-muted-foreground">{hint}</p> : null}
            {mounted ? children : null}
          </div>
        </div>
      </div>
    </section>
  );
}


export function ProgressBoard() {
  const router = useRouter();
  const [data, setData] = useState<ProgressPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const session = await api<SessionResponse>("/api/auth/session");
    if (!session.user) {
      router.replace("/");
      return;
    }
    if (session.user.role !== "student") {
      router.replace("/?notice=student-only");
      return;
    }
    setData(await api<ProgressPayload>("/api/student/progress"));
  }, [router]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch after paint
    load()
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "讀取失敗");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  return (
    <PageEnter className="flex min-h-full flex-col">
      <AppHeader title="進度" busy={loading} studentNav />
      <main className="mx-auto grid w-full max-w-xl flex-1 content-start gap-3 px-4 py-4">
        {loading ? <p className="text-sm text-muted-foreground lg:col-span-2">正在讀取進度…</p> : null}
        {error ? (
          <p className="text-sm text-destructive lg:col-span-2" role="alert">
            {error}
          </p>
        ) : null}
        {data ? (
          <div className="ios-stagger contents">
            <Content data={data} />
          </div>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-xl px-4 py-6 text-[12px] leading-5 text-muted-foreground">
        e1RM 是估算，不是實測最大重量。{MEDICAL_DISCLAIMER}
      </footer>
    </PageEnter>
  );
}

function Empty({ text = "還沒有足夠紀錄。" }: { text?: string }) {
  return <p className="py-6 text-center text-[15px] text-muted-foreground">{text}</p>;
}

function Content({ data }: { data: ProgressPayload }) {
  const baseline = Object.fromEntries(data.baselines.lifts.map((b) => [b.lift, b.kg])) as Partial<
    Record<MainLift, number>
  >;
  const ss = data.steadyState;

  return (
    <>
      {/* 力量穩態：最重要，放最上面 */}
      <section className="glass-card px-4 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[24px] leading-tight font-semibold">蹲／推／拉</h2>
          <span className="text-[12px] text-muted-foreground">全部歷史</span>
        </div>
        {data.weeklyE1rm.length === 0 ? (
          <Empty />
        ) : (
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.weeklyE1rm.map((w) => ({ ...w, label: md(w.weekStart) }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis domain={["dataMin - 10", "dataMax + 5"]} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v, name) => [`${v} kg`, name]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {MAIN_LIFTS.map((lift) => (
                  <Line key={lift} dataKey={lift} name={LIFT_LABEL[lift]} stroke={LIFT_COLOR[lift]} strokeWidth={2.5} dot={{ r: 2 }} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="glass-card px-4 py-4">
        <h2 className="text-[24px] leading-tight font-semibold">每週訓練量</h2>
        {data.weeklyVolume.length === 0 ? (
          <Empty />
        ) : (
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.weeklyVolume.map((w) => ({ ...w, label: md(w.weekStart), t: Math.round(w.tonnageKg / 100) / 10 }))} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis yAxisId="t" tick={AXIS} tickLine={false} axisLine={false} unit="t" />
                <YAxis yAxisId="s" orientation="right" tick={AXIS} tickLine={false} axisLine={false} width={28} />
                <Tooltip formatter={(v, name) => (name === "噸位" ? [`${v} 噸`, name] : [`${v} 組`, name])} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="t" dataKey="t" name="噸位" fill="#d4d4d8" radius={[6, 6, 0, 0]} />
                <Line yAxisId="s" dataKey="workingSets" name="正式組數" stroke="var(--brand)" strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <Section title="力量穩態" hint={ss.detail} summary={`${ss.status} · 第 ${ss.weekInPhase}/${ss.typicalMaxWeeks} 週`}>
        <p className="text-lg font-semibold text-brand">{ss.status}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden>
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${Math.min(100, (ss.weekInPhase / ss.typicalMaxWeeks) * 100)}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          第 {ss.weekInPhase} / {ss.typicalMaxWeeks} 週
        </p>
        <ul className="mt-3 grid gap-2">
          {ss.lifts.map((l) => (
            <li key={l.lift} className="flex items-baseline justify-between gap-2 rounded-xl bg-white/[0.05] px-3 py-2 text-sm">
              <span className="font-medium">
                {l.label}
                {l.isPr ? <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] text-brand">PR</span> : null}
              </span>
              <span className="text-right tabular-nums">
                {kg(l.recentBest)}
                <span className={`ml-2 text-xs ${TREND_COLOR[l.trend]}`}>
                  {TREND_LABEL[l.trend]}
                  {l.changePct !== null ? ` ${l.changePct > 0 ? "+" : ""}${l.changePct}%` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          比較近 2 週與前 2 週的最佳 e1RM：≥ +1% 上升、≤ −2% 下滑，其餘持平。PR＝高於更早紀錄與初始成績。
        </p>
      </Section>

      <Section title="各期成績" summary={`${data.phases.length} 個時期`} hint="每個時期正式組的最佳 e1RM；括號內為最重一組。">
        {data.phases.length === 0 ? (
          <Empty />
        ) : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[320px] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-1 py-1 font-medium">時期</th>
                  {MAIN_LIFTS.map((l) => (
                    <th key={l} className="px-1 py-1 text-right font-medium">
                      {LIFT_LABEL[l]}
                    </th>
                  ))}
                  <th className="px-1 py-1 text-right font-medium">總和</th>
                </tr>
              </thead>
              <tbody>
                {data.baselines.lifts.length ? (
                  <tr className="border-t border-white/10">
                    <td className="px-1 py-2">
                      <p className="font-medium">{data.baselines.source ?? "初始"}</p>
                      <p className="text-[11px] text-muted-foreground">{data.baselines.date}</p>
                    </td>
                    {MAIN_LIFTS.map((l) => (
                      <td key={l} className="px-1 py-2 text-right">
                        {baseline[l] ?? "—"}
                      </td>
                    ))}
                    <td className="px-1 py-2 text-right">{data.baselines.total ?? "—"}</td>
                  </tr>
                ) : null}
                {data.phases.map((p) => (
                  <tr key={`${p.key}-${p.from}`} className="border-t border-white/10">
                    <td className="px-1 py-2">
                      <p className="font-medium">{p.phaseLabel}</p>
                      {data.student.historyNote ? (
                        <p className="text-[11px] text-muted-foreground">{p.blockName}</p>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">
                        {md(p.from)}–{md(p.to)} · {p.weeks} 週
                      </p>
                    </td>
                    {MAIN_LIFTS.map((l) => (
                      <td key={l} className="px-1 py-2 text-right align-top">
                        <p>{p.bestE1rm[l] !== null ? formatKg(p.bestE1rm[l]!) : "—"}</p>
                        {p.topSet[l] ? (
                          <p className="text-[11px] text-muted-foreground">
                            ({formatKg(p.topSet[l]!.loadKg)}×{p.topSet[l]!.reps})
                          </p>
                        ) : null}
                      </td>
                    ))}
                    <td className="px-1 py-2 text-right align-top font-medium">
                      {p.total !== null ? formatKg(p.total) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="每堂訓練量" summary="噸位與平均 RPE">
        {data.sessions.length === 0 ? (
          <Empty />
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.sessions.map((s) => ({ ...s, label: md(s.date) }))} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis yAxisId="t" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis yAxisId="r" orientation="right" domain={[5, 10]} tick={AXIS} tickLine={false} axisLine={false} width={28} />
                <Tooltip formatter={(v, name) => (name === "噸位" ? [`${v} kg`, name] : [v, name])} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="t" dataKey="tonnageKg" name="噸位" fill={TONNAGE_COLOR} fillOpacity={0.33} radius={[4, 4, 0, 0]} />
                <Line yAxisId="r" dataKey="avgRpe" name="平均 RPE" stroke={RPE_COLOR} strokeWidth={2} dot={false} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>
    </>
  );
}
