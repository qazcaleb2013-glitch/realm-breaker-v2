"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import type { MainLift } from "@/lib/domain";
import { MEDICAL_DISCLAIMER, READINESS_ELEMENTS, formatKg } from "@/lib/labels";
import { LIFT_LABEL, MAIN_LIFTS, TREND_LABEL, type Trend } from "@/lib/progress/analytics";
import type { ProgressPayload } from "@/lib/progress/payload";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

const TONNAGE_COLOR = "var(--chart-1)";
const SETS_COLOR = "var(--chart-2)";
const RPE_COLOR = "var(--chart-3)";
const GRID_COLOR = "var(--border)";
const LIFT_COLOR: Record<MainLift, string> = {
  squat: "var(--chart-1)",
  bench: "var(--chart-2)",
  deadlift: "var(--chart-3)",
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

type LiftStd = { prKg: number | null; set3Kg: number | null; set5Kg: number | null };
type ProfileResp = { profile: Record<string, unknown> & Record<MainLift, LiftStd> };

function BestScores({ data, onSaved }: { data: ProgressPayload; onSaved: () => Promise<void> }) {
  const [profile, setProfile] = useState<ProfileResp["profile"] | null>(null);
  const [draft, setDraft] = useState<Record<MainLift, Record<keyof LiftStd, string>> | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toDraft = (p: ProfileResp["profile"]) =>
    Object.fromEntries(
      MAIN_LIFTS.map((l) => [
        l,
        {
          prKg: p[l]?.prKg?.toString() ?? "",
          set3Kg: p[l]?.set3Kg?.toString() ?? "",
          set5Kg: p[l]?.set5Kg?.toString() ?? "",
        },
      ]),
    ) as Record<MainLift, Record<keyof LiftStd, string>>;

  useEffect(() => {
    api<ProfileResp>("/api/student/profile")
      .then((r) => {
        setProfile(r.profile);
        setDraft(toDraft(r.profile));
      })
      .catch(() => setMsg("讀取最佳成績失敗"));
  }, []);

  const best = (l: MainLift) => profile?.[l]?.prKg ?? null;
  const total = MAIN_LIFTS.every((l) => best(l) !== null)
    ? Math.round(MAIN_LIFTS.reduce((s, l) => s + (best(l) ?? 0), 0) * 10) / 10
    : null;

  async function save() {
    if (!profile || !draft) return;
    setSaving(true);
    setMsg(null);
    try {
      const n = (v: string) => (v.trim() === "" ? null : Number(v));
      const body: Record<string, unknown> = { ...profile };
      for (const l of MAIN_LIFTS) body[l] = { prKg: n(draft[l].prKg), set3Kg: n(draft[l].set3Kg), set5Kg: n(draft[l].set5Kg) };
      const r = await api<ProfileResp>("/api/student/profile", { method: "PUT", body: JSON.stringify(body) });
      setProfile(r.profile);
      setDraft(toDraft(r.profile));
      setEditing(false);
      setMsg("已儲存");
      await onSaved();
    } catch (caught) {
      setMsg(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full rounded-lg bg-white/[0.04] px-2 py-1.5 text-center text-sm tabular-nums ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-brand";

  return (
    <section className="glass-card px-4 py-3.5 sm:px-5 lg:col-span-2">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold tracking-tight">最佳成績</h2>
        {editing ? (
          <div className="flex gap-3 text-sm">
            <button type="button" className="text-muted-foreground" onClick={() => { setEditing(false); if (profile) setDraft(toDraft(profile)); }}>
              取消
            </button>
            <button type="button" className="font-semibold text-brand disabled:opacity-50" disabled={saving} onClick={() => void save()}>
              {saving ? "儲存中…" : "儲存"}
            </button>
          </div>
        ) : (
          <button type="button" className="text-sm font-medium text-brand disabled:opacity-50" disabled={!profile} onClick={() => { setMsg(null); setEditing(true); }}>
            編輯
          </button>
        )}
      </div>
      {editing && draft ? (
        <div className="grid gap-2">
          <div className="grid grid-cols-[3rem_1fr_1fr_1fr] gap-2 text-center text-[11px] text-muted-foreground">
            <span />
            <span>1RM</span>
            <span>3RM</span>
            <span>5RM</span>
          </div>
          {MAIN_LIFTS.map((l) => (
            <div key={l} className="grid grid-cols-[3rem_1fr_1fr_1fr] items-center gap-2">
              <span className="text-sm font-medium">{LIFT_LABEL[l]}</span>
              {(["prKg", "set3Kg", "set5Kg"] as const).map((f) => (
                <input
                  key={f}
                  inputMode="decimal"
                  className={input}
                  placeholder="kg"
                  value={draft[l][f]}
                  onChange={(e) => setDraft({ ...draft, [l]: { ...draft[l], [f]: e.target.value } })}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {MAIN_LIFTS.map((l) => (
            <div key={l} className="rounded-xl bg-white/[0.05] px-1 py-2">
              <p className="text-[11px] text-muted-foreground">{LIFT_LABEL[l]}</p>
              <p className="text-base font-semibold tabular-nums">{best(l) !== null ? formatKg(best(l)!) : "—"}</p>
              {data.current1rm[l] !== null ? (
                <p className="text-[10px] text-muted-foreground tabular-nums">估 {formatKg(data.current1rm[l]!)}</p>
              ) : null}
            </div>
          ))}
          <div className="rounded-xl bg-brand/10 px-1 py-2">
            <p className="text-[11px] text-brand">總和</p>
            <p className="text-base font-semibold tabular-nums">{total !== null ? formatKg(total) : "—"}</p>
            {data.current1rm.total !== null ? (
              <p className="text-[10px] text-brand tabular-nums">估 {formatKg(data.current1rm.total)}</p>
            ) : null}
          </div>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        {msg ? <span className={msg === "已儲存" ? "text-success" : "text-destructive"}>{msg} · </span> : null}
        單位 kg，點「編輯」填寫實測最佳 1RM／3RM／5RM。「估」為近 2 週 e1RM。
      </p>
    </section>
  );
}

function Empty({ text = "還沒有足夠紀錄。" }: { text?: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

const HEALTH_FIELDS = [
  { key: "steps", label: "步數", unit: "步", placeholder: "例如 8000", step: "1" },
  ...READINESS_ELEMENTS,
] as const;
type HealthKey = (typeof HEALTH_FIELDS)[number]["key"];
type HealthEntry = { date: string; note: string } & Record<HealthKey, number | null>;

function todayTaipei() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

function HealthLog() {
  const [entries, setEntries] = useState<HealthEntry[]>([]);
  const [date, setDate] = useState(todayTaipei());
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fill = useCallback((list: HealthEntry[], d: string) => {
    const e = list.find((x) => x.date === d);
    setForm(Object.fromEntries(HEALTH_FIELDS.map((f) => [f.key, e?.[f.key]?.toString() ?? ""])));
  }, []);

  useEffect(() => {
    api<{ entries: HealthEntry[] }>("/api/student/health")
      .then((r) => {
        setEntries(r.entries);
        fill(r.entries, todayTaipei());
      })
      .catch(() => setMsg("讀取健康紀錄失敗"));
  }, [fill]);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const r = await api<{ entries: HealthEntry[] }>("/api/student/health", {
        method: "PUT",
        body: JSON.stringify({ date, ...form }),
      });
      setEntries(r.entries);
      setMsg("已儲存");
    } catch (caught) {
      setMsg(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">日期</span>
        <input
          type="date"
          value={date}
          max={todayTaipei()}
          onChange={(e) => {
            setDate(e.target.value);
            fill(entries, e.target.value);
            setMsg(null);
          }}
          className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-sm ring-1 ring-white/15"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        {HEALTH_FIELDS.map((f) => (
          <label key={f.key} className="rounded-xl bg-white/[0.05] px-3 py-2">
            <span className="block text-[11px] text-muted-foreground">
              {f.label} <span className="opacity-70">{f.unit}</span>
            </span>
            <input
              inputMode="decimal"
              placeholder={f.placeholder}
              value={form[f.key] ?? ""}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              className="w-full bg-transparent text-base font-semibold tabular-nums outline-none"
            />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="flex-1 rounded-xl bg-white py-2.5 text-sm font-semibold text-black active:opacity-80 disabled:opacity-50"
        >
          {saving ? "儲存中…" : "儲存這天"}
        </button>
        {/* TODO: 原生殼（iOS Capacitor Health／HealthKit、Android Health Connect）上線後啟用；網頁無法直接讀取 HealthKit。 */}
        <button
          type="button"
          disabled
          title="iOS／Android App 版本推出後支援"
          className="rounded-xl bg-white/[0.05] px-3 py-2.5 text-sm text-muted-foreground"
        >
          同步健康（即將推出）
        </button>
      </div>
      {msg ? <p className={`text-xs ${msg === "已儲存" ? "text-success" : "text-destructive"}`}>{msg}</p> : null}
      <p className="text-[11px] leading-5 text-muted-foreground">
        可只填部分項目。Apple 健康／Google Health Connect 同步需 iOS／Android App，之後推出。
      </p>
      {entries.length ? (
        <ul className="grid gap-1 text-xs tabular-nums">
          {entries.slice(0, 7).map((e) => (
            <li key={e.date} className="flex justify-between gap-2 border-t border-white/10 pt-1">
              <button type="button" className="text-brand" onClick={() => { setDate(e.date); fill(entries, e.date); }}>
                {md(e.date)}
              </button>
              <span className="truncate text-muted-foreground">
                {[
                  e.steps != null ? `${e.steps} 步` : null,
                  e.sleepHours != null ? `睡 ${e.sleepHours}h` : null,
                  e.hrvMs != null ? `HRV ${e.hrvMs}` : null,
                  e.bodyweightKg != null ? `${e.bodyweightKg}kg` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ProgressBoard() {
  const router = useRouter();
  const [data, setData] = useState<ProgressPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [remountKey, setRemountKey] = useState(0);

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

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
  }


  /** Soft refresh: refetch progress + remount enter animations. Not a demo DB wipe. */
  async function refreshPage() {
    setBusy(true);
    setError(null);
    try {
      setRemountKey((key) => key + 1);
      await load();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "重整失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageEnter className="flex min-h-full flex-col" remountKey={remountKey}>
      <AppHeader
        kicker="Realm Breaker"
        title="進度"
        meta={
          data
            ? `${data.student.name} · ${data.current.blockName} · W${data.current.weekNo} ${data.current.phase}${data.student.historyNote ? ` · ${data.student.historyNote}` : ""}`
            : "學生"
        }
        busy={busy || loading}
        studentNav
        onLogout={() => void logout()}
        onRefresh={() => void refreshPage()}
      />
      <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-3 px-4 py-6">
        {loading ? <p className="text-sm text-muted-foreground lg:col-span-2">正在讀取進度…</p> : null}
        {error ? (
          <p className="text-sm text-destructive lg:col-span-2" role="alert">
            {error}
          </p>
        ) : null}
        {data ? (
          <div className="ios-stagger contents">
            <Content data={data} reload={load} />
          </div>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-xs leading-5 text-muted-foreground">
        e1RM 為估算值（Epley 公式加上 RPE 保留次數），不是實測最大重量。{MEDICAL_DISCLAIMER}
      </footer>
    </PageEnter>
  );
}

function Content({ data, reload }: { data: ProgressPayload; reload: () => Promise<void> }) {
  const baseline = Object.fromEntries(data.baselines.lifts.map((b) => [b.lift, b.kg])) as Partial<
    Record<MainLift, number>
  >;
  const ss = data.steadyState;

  return (
    <>
      {/* 力量穩態：最重要，放最上面 */}
      {data.student.historyNote ? (
        <p className="rounded-2xl bg-warning/12 px-4 py-2 text-xs leading-5 text-warning lg:col-span-2">
          歷史紀錄匯入自舊試算表 · {data.student.historyNote}。未記 RPE 的組以 RPE 未知處理（e1RM 偏保守）。
        </p>
      ) : null}
      <BestScores data={data} onSaved={reload} />
      <Section title="力量穩態" hint={ss.detail} summary={`${ss.status} · 第 ${ss.weekInPhase}/${ss.typicalMaxWeeks} 週`} defaultOpen>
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

      <Section title="每週訓練量" summary="噸位與正式組數" hint="正式組噸位（重量 × 次數，含輔助項）與正式組數，依 ISO 週（週一起算）。">
        {data.weeklyVolume.length === 0 ? (
          <Empty />
        ) : (
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.weeklyVolume.map((w) => ({ ...w, label: md(w.weekStart), t: Math.round(w.tonnageKg / 100) / 10 }))} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                <YAxis yAxisId="t" tick={AXIS} tickLine={false} axisLine={false} unit="t" />
                <YAxis yAxisId="s" orientation="right" tick={AXIS} tickLine={false} axisLine={false} width={28} />
                <Tooltip formatter={(v, name) => (name === "噸位" ? [`${v} 噸`, name] : [`${v} 組`, name])} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="t" dataKey="t" name="噸位" fill={TONNAGE_COLOR} radius={[6, 6, 0, 0]} />
                <Line yAxisId="s" dataKey="workingSets" name="正式組數" stroke={SETS_COLOR} strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Section>

      <Section title="訓練曲線" summary="每堂噸位與平均 RPE" hint="每堂課的正式組噸位與平均 RPE。">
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

      <Section title="進步曲線" summary="每週最佳 e1RM 與相對初始" hint="每週最佳估算 e1RM；虛線為初始成績。">
        {data.weeklyE1rm.length === 0 ? (
          <Empty />
        ) : (
          <div className="grid gap-4">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.weeklyE1rm.map((w) => ({ ...w, label: md(w.weekStart) }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke={GRID_COLOR} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
                  <YAxis domain={["dataMin - 10", "dataMax + 5"]} tick={AXIS} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v, name) => [`${v} kg`, name]} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {MAIN_LIFTS.map((lift) =>
                    baseline[lift] ? (
                      <ReferenceLine key={`b-${lift}`} y={baseline[lift]} stroke={LIFT_COLOR[lift]} strokeDasharray="4 4" strokeOpacity={0.6} />
                    ) : null,
                  )}
                  {MAIN_LIFTS.map((lift) => (
                    <Line key={lift} dataKey={lift} name={LIFT_LABEL[lift]} stroke={LIFT_COLOR[lift]} strokeWidth={2.5} dot={{ r: 2 }} connectNulls />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="h-40">
              <p className="mb-1 text-xs text-muted-foreground">相對初始成績（%）</p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={MAIN_LIFTS.map((lift) => {
                    const start = baseline[lift];
                    const now = data.current1rm[lift];
                    return {
                      name: LIFT_LABEL[lift],
                      pct: start && now ? Math.round(((now - start) / start) * 1000) / 10 : 0,
                    };
                  })}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" tick={AXIS} unit="%" tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="name" tick={AXIS} tickLine={false} axisLine={false} width={40} />
                  <Tooltip formatter={(v) => [`${v}%`, "進步"]} />
                  <Bar dataKey="pct" fill={TONNAGE_COLOR} radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </Section>
      <Section title="健康紀錄" summary="步數、睡眠、HRV、心跳、體重、腰圍、握力" hint="每天一筆，手動輸入；不影響當日課表。">
        <HealthLog />
      </Section>
    </>
  );
}
