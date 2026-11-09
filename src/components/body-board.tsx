"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CartesianGrid, Line, LineChart, Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppHeader } from "@/components/app-header";
import { MeetContext } from "@/components/meet-context";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import type { BodyCompPayload, BodyPoint } from "@/lib/body-comp";
import { MEDICAL_DISCLAIMER, formatKg } from "@/lib/labels";

type SessionResponse = { user: { role: "student" | "coach"; name: string } | null };

const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };

function md(iso: string) {
  const [, month, day] = iso.split("-").map(Number);
  return `${month}/${day}`;
}

function signed(value: number | null, unit: string) {
  if (value == null) return "再一筆就能比較";
  const sign = value > 0 ? "+" : "";
  return `${sign}${formatKg(value)} ${unit}`;
}

function todayTaipei() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

export function BodyBoard() {
  const router = useRouter();
  const [data, setData] = useState<BodyCompPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [remountKey, setRemountKey] = useState(0);
  const [date, setDate] = useState("");
  const [form, setForm] = useState({ bodyweightKg: "", waistCm: "", steps: "" });
  const [msg, setMsg] = useState<string | null>(null);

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
    setData(await api<BodyCompPayload>("/api/student/body"));
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Taipei today is only known on the client
    setDate(todayTaipei());
    let active = true;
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

  function fill(point: BodyPoint) {
    setDate(point.date);
    setForm({
      bodyweightKg: point.bodyweightKg == null ? "" : String(point.bodyweightKg),
      waistCm: point.waistCm == null ? "" : String(point.waistCm),
      steps: point.previousDaySteps == null ? "" : String(point.previousDaySteps),
    });
    setMsg(null);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/student/health", {
        method: "PUT",
        body: JSON.stringify({ date, ...form }),
      });
      await load();
      setMsg("已儲存");
    } catch (caught) {
      setMsg(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  const rows = (data?.points ?? []).map((point) => ({
    ...point,
    label: md(point.date),
    meet: data?.meets.find((meet) => meet.date === point.date)?.name ?? null,
  }));

  return (
    <PageEnter className="flex min-h-full flex-col" remountKey={remountKey}>
      <AppHeader title="體組成" busy={busy || loading} studentNav />
      <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-3 px-4 py-6">
        {loading ? <p className="text-sm text-muted-foreground">正在讀取體組成…</p> : null}
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        {data ? (
          <>
            <section className="glass-card grid gap-3 px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">這段變化</h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    數字來自晨間監測。步數是前一天走到的，不是當天。
                  </p>
                </div>
                <MeetContext meets={data.meets} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="體重" value={signed(data.delta.bodyweightKg, "kg")} />
                <Stat label="腰圍" value={signed(data.delta.waistCm, "cm")} />
                <Stat label="前一天步數" value={signed(data.delta.previousDaySteps, "步")} />
              </div>
              {data.latest ? (
                <p className="text-xs text-muted-foreground">
                  最近 {md(data.latest.date)}
                  {data.latest.bodyweightKg != null ? ` · ${formatKg(data.latest.bodyweightKg)} kg` : ""}
                  {data.latest.waistCm != null ? ` · 腰 ${formatKg(data.latest.waistCm)} cm` : ""}
                  {data.latest.previousDaySteps != null ? ` · ${data.latest.previousDaySteps} 步（${md(data.latest.stepDate)}）` : ""}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">還沒有體重、腰圍或步數。晨間監測填了就會出現在這裡。</p>
              )}
            </section>

            <section className="glass-card px-4 py-4">
              <h2 className="text-base font-semibold">體重與腰圍</h2>
              {rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">還沒有曲線。</p>
              ) : (
                <div className="mt-3 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
                      <YAxis tick={AXIS} tickLine={false} axisLine={false} domain={["dataMin - 2", "dataMax + 2"]} />
                      <Tooltip />
                      {rows.filter((row) => row.meet).map((row) => (
                        <ReferenceLine key={row.label} x={row.label} stroke="var(--warning)" strokeDasharray="3 3" />
                      ))}
                      <Line dataKey="bodyweightKg" name="體重" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 2 }} connectNulls />
                      <Line dataKey="waistCm" name="腰圍" stroke="var(--chart-2)" strokeWidth={2.5} dot={{ r: 2 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              <MeetNote rows={rows} />
            </section>

            <section className="glass-card px-4 py-4">
              <h2 className="text-base font-semibold">前一天步數</h2>
              <p className="mt-1 text-xs text-muted-foreground">橫軸是打卡日，數字是前一天的步數。</p>
              {rows.some((row) => row.previousDaySteps != null) ? (
                <div className="mt-3 h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
                      <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Bar dataKey="previousDaySteps" name="前一天步數" fill="var(--chart-3)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">還沒有步數。</p>
              )}
            </section>

            <section className="glass-card grid gap-3 px-4 py-4">
              <h2 className="text-base font-semibold">補記一天</h2>
              <p className="text-xs leading-5 text-muted-foreground">
                晨間監測已經寫過的不會被清掉。這裡只補體重、腰圍和前一天步數。
              </p>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>日期</span>
                <input
                  type="date"
                  value={date}
                  max={todayTaipei()}
                  onChange={(event) => setDate(event.target.value)}
                  className="rounded-lg bg-white/[0.04] px-2 py-1.5 ring-1 ring-white/15"
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Field label="體重" unit="kg" value={form.bodyweightKg} onChange={(value) => setForm({ ...form, bodyweightKg: value })} />
                <Field label="腰圍" unit="cm" value={form.waistCm} onChange={(value) => setForm({ ...form, waistCm: value })} />
                <Field label="前一天步數" unit="步" value={form.steps} onChange={(value) => setForm({ ...form, steps: value })} />
              </div>
              <button
                type="button"
                disabled={busy || !date}
                onClick={() => void save()}
                className="h-11 rounded-xl bg-white text-sm font-semibold text-black disabled:opacity-50"
              >
                {busy ? "儲存中…" : "儲存這天"}
              </button>
              {msg ? <p className={`text-xs ${msg === "已儲存" ? "text-success" : "text-destructive"}`}>{msg}</p> : null}
            </section>

            <section className="glass-card px-4 py-4">
              <h2 className="text-base font-semibold">最近紀錄</h2>
              {data.points.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">還沒有紀錄。</p>
              ) : (
                <ul className="mt-2 grid gap-1">
                  {[...data.points].reverse().slice(0, 14).map((point) => (
                    <li key={point.date} className="flex items-baseline justify-between gap-3 border-t border-white/10 py-2 text-sm">
                      <button type="button" className="text-brand" onClick={() => fill(point)}>
                        {md(point.date)}
                      </button>
                      <span className="truncate text-right text-muted-foreground tabular-nums">
                        {[
                          point.bodyweightKg != null ? `${formatKg(point.bodyweightKg)} kg` : null,
                          point.waistCm != null ? `腰 ${formatKg(point.waistCm)}` : null,
                          point.previousDaySteps != null ? `${point.previousDaySteps} 步` : null,
                        ].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 py-6 text-xs leading-5 text-muted-foreground">
        {MEDICAL_DISCLAIMER}
      </footer>
    </PageEnter>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/[0.05] px-2 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Field({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="rounded-xl bg-white/[0.05] px-3 py-2">
      <span className="block text-[11px] text-muted-foreground">{label} · {unit}</span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full bg-transparent text-base font-semibold tabular-nums outline-none"
      />
    </label>
  );
}

function MeetNote({ rows }: { rows: { label: string; meet: string | null }[] }) {
  const marks = rows.filter((row) => row.meet);
  if (marks.length === 0) return null;
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      直向虛線是比賽日：{marks.map((row) => `${row.meet} ${row.label}`).join("、")}
    </p>
  );
}
