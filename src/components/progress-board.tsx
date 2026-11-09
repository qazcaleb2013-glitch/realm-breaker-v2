"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppHeader } from "@/components/app-header";
import { MeetContext } from "@/components/meet-context";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import { isoWeekStart } from "@/lib/date-utils";
import type { MainLift } from "@/lib/domain";
import { MEDICAL_DISCLAIMER, READINESS_ELEMENTS, formatKg } from "@/lib/labels";
import { LIFT_LABEL, MAIN_LIFTS, TREND_LABEL, type Trend } from "@/lib/progress/analytics";
import type { ProgressPayload } from "@/lib/progress/payload";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

const GRID_COLOR = "var(--border)";
const LIFT_COLOR: Record<MainLift, string> = {
  squat: "var(--brand)",
  bench: "var(--done)",
  deadlift: "#52525b",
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

type RecoveryKey = "hrvMs" | "sleepHours" | "restingHrBpm" | "bodyweightKg";
const RECOVERY_KEYS: RecoveryKey[] = ["hrvMs", "sleepHours", "restingHrBpm", "bodyweightKg"];
type HealthRow = { date: string } & Partial<Record<RecoveryKey, number | null>>;

/** 晨間數據的恢復曲線：HRV、睡眠、靜態心跳、體重，一條一條看，哪天高、哪天低一眼看出來。 */
function RecoveryCurve() {
  const [entries, setEntries] = useState<HealthRow[] | null>(null);
  const [metric, setMetric] = useState<RecoveryKey>("hrvMs");

  useEffect(() => {
    let active = true;
    api<{ entries: HealthRow[] }>("/api/student/health")
      .then((r) => {
        if (active) setEntries(r.entries);
      })
      .catch(() => {
        if (active) setEntries([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const meta = READINESS_ELEMENTS.find((item) => item.key === metric);
  const rows = (entries ?? [])
    .filter((row) => typeof row[metric] === "number")
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({ label: md(row.date), value: row[metric] as number }));

  return (
    <section className="glass-card px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[24px] leading-tight font-semibold">恢復曲線</h2>
        <span className="text-[12px] text-muted-foreground">晨間數據</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {RECOVERY_KEYS.map((key) => {
          const item = READINESS_ELEMENTS.find((element) => element.key === key);
          const selected = key === metric;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => setMetric(key)}
              className={`h-10 rounded-full px-3 text-sm ${selected ? "bg-brand text-black font-semibold" : "bg-white/[0.06] text-muted-foreground"}`}
            >
              {item?.label}
            </button>
          );
        })}
      </div>
      {entries === null ? (
        <p className="mt-3 text-sm text-muted-foreground">正在讀取晨間數據…</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">還沒有{meta?.label}的紀錄。在登入時或「我的」頁輸入晨間數據，曲線就會出現。</p>
      ) : (
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={GRID_COLOR} vertical={false} />
              <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
              <YAxis domain={["dataMin - 2", "dataMax + 2"]} tick={AXIS} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => [`${v} ${meta?.unit ?? ""}`, meta?.label ?? ""]} />
              <Line dataKey="value" name={meta?.label} stroke="var(--brand)" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function Content({ data }: { data: ProgressPayload }) {
  const baseline = Object.fromEntries(data.baselines.lifts.map((b) => [b.lift, b.kg])) as Partial<
    Record<MainLift, number>
  >;
  const ss = data.steadyState;
  const [range, setRange] = useState<"all" | "cycle" | "12">("all");
  const phaseByWeek = new Map<string, string>();
  for (const session of data.sessions) if (session.phase) phaseByWeek.set(isoWeekStart(session.date), session.phase);
  const pick = <T extends { weekStart: string }>(rows: T[]) => {
    if (range === "12") return rows.slice(-12);
    if (range === "cycle") return rows.filter((row) => phaseByWeek.get(row.weekStart) === data.phaseKey);
    return rows;
  };
  const e1rm = pick(data.weeklyE1rm);
  const rpeGaps = pick(data.weeklyRpe).slice(-8);
  const phaseChart = data.phases.map((p) => ({
    label: md(p.from),
    ...Object.fromEntries(MAIN_LIFTS.map((l) => [l, p.bestE1rm[l]])),
    total: p.total,
  }));

  return (
    <>
      <section className="glass-card grid gap-3 px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] leading-tight font-semibold">訓練趨勢</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">每週 e1RM 的頭尾差。</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <MeetContext meets={data.meets} />
            <Link href="/student/body" className="text-sm font-medium text-brand">
              體組成趨勢
            </Link>
          </div>
        </div>
        <ul className="grid gap-2 sm:grid-cols-3">
          {data.liftDeltas.map((row) => (
            <li key={row.lift} className="rounded-xl bg-white/[0.05] px-3 py-2">
              <p className="text-[11px] text-muted-foreground">{row.label}</p>
              <p className={`text-lg font-semibold tabular-nums ${row.deltaKg != null && row.deltaKg > 0 ? "text-success" : row.deltaKg != null && row.deltaKg < 0 ? "text-destructive" : ""}`}>
                {row.deltaKg == null ? (row.toKg == null ? "—" : `e1RM ${formatKg(row.toKg)}`) : `${row.deltaKg > 0 ? "+" : ""}${formatKg(row.deltaKg)} kg`}
              </p>
              <p className="text-[11px] leading-5 text-muted-foreground">
                {row.samples >= 2 && row.fromKg != null && row.toKg != null
                  ? `${formatKg(row.fromKg)} → ${formatKg(row.toKg)}${row.deltaPct != null ? ` · ${row.deltaPct > 0 ? "+" : ""}${row.deltaPct}%` : ""}`
                  : row.toKg != null
                    ? "只有一週，還看不出變化"
                    : "這段還沒有正式組"}
                {row.heaviestLoadKg != null ? ` · 最重 ${formatKg(row.heaviestLoadKg)} kg` : ""}
              </p>
            </li>
          ))}
        </ul>
      </section>
      {/* 力量：蹲推拉的 e1RM 趨勢與穩態放在同一格 */}
      <section className="glass-card px-4 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[24px] leading-tight font-semibold">蹲／推／拉</h2>
        </div>
        <div className="mt-3 flex gap-2">
          {([["all", "全部歷史"], ["cycle", "本週期"], ["12", "12 週"]] as const).map(([key, label]) => (
            <button key={key} type="button" className={`rounded-full border px-3 py-1 text-[12px] ${range === key ? "border-brand text-brand" : "border-border text-muted-foreground"}`} onClick={() => setRange(key)}>
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {MAIN_LIFTS.map((lift) => {
            const series = e1rm.map((row) => row[lift]).filter((value): value is number => value != null);
            const delta = series.length >= 2 ? Math.round((series[series.length - 1] - series[0]) * 10) / 10 : null;
            return (
              <div key={lift} className="rounded-xl bg-white/[0.05] px-2 py-2">
                <p className="text-[12px] text-muted-foreground">{LIFT_LABEL[lift]}</p>
                <p className="rb-num text-[15px]">{data.current1rm[lift] ?? "—"}</p>
                <p className="rb-num text-[12px] text-muted-foreground">{delta == null ? "區間增減 —" : `區間 ${delta > 0 ? "+" : ""}${delta}`}</p>
              </div>
            );
          })}
        </div>
        {e1rm.length === 0 ? (
          <Empty />
        ) : (
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={e1rm.map((w) => ({ ...w, label: md(w.weekStart) }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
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
        <div className="mt-5 border-t border-white/10 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-semibold">力量穩態</h3>
            <span className="text-[12px] text-muted-foreground">{ss.status} · 第 {ss.weekInPhase}/{ss.typicalMaxWeeks} 週</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden>
            <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (ss.weekInPhase / ss.typicalMaxWeeks) * 100)}%` }} />
          </div>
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
        </div>
      </section>

      {rpeGaps.length > 0 ? (
        <section className="glass-card px-4 py-4">
          <h2 className="text-[24px] leading-tight font-semibold">實際 RPE 與目標</h2>
          <ul className="mt-3 grid gap-1">
            {rpeGaps.map((week) => (
              <li key={week.weekStart} className="flex justify-between text-[12px]">
                <span className="text-muted-foreground">{md(week.weekStart)} 實際減目標 RPE</span>
                <span className={`rb-num ${week.gap >= 1 ? "text-destructive" : ""}`}>{week.gap > 0 ? `+${week.gap}` : week.gap}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-muted-foreground">正數代表這週正式組平均比目標更累。熱身不計。</p>
        </section>
      ) : null}

      <RecoveryCurve />

      <Section title="各期成績" summary={`${data.phases.length} 個時期`} hint="每個時期正式組的最佳 e1RM；括號內為最重一組。">
        {data.phases.length > 1 ? (
          <div className="mt-1 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={phaseChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis domain={["dataMin - 10", "dataMax + 5"]} tick={AXIS} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v, name) => [`${v} kg`, name]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {MAIN_LIFTS.map((lift) => (
                  <Line key={lift} dataKey={lift} name={LIFT_LABEL[lift]} stroke={LIFT_COLOR[lift]} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                ))}
                <Line dataKey="total" name="總和" stroke="#71717a" strokeDasharray="4 4" strokeWidth={2} dot={{ r: 2 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : null}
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
    </>
  );
}
