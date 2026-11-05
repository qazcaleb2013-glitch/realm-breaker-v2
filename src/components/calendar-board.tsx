"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { api } from "@/lib/api-client";
import type { CompetitionView } from "@/lib/calendar/competitions";

type Resp = { today: string; competitions: CompetitionView[] };
type Form = { id?: string; name: string; date: string; time: string; location: string; notes: string; remind: number[] };
const REMIND_OPTIONS = [14, 7, 3, 1, 0];
const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const empty = (date: string): Form => ({ name: "", date, time: "", location: "", notes: "", remind: [7, 1, 0] });
const pad = (n: number) => String(n).padStart(2, "0");
const field = "h-11 w-full rounded-lg border border-input bg-white/[0.04] px-3 text-[15px] text-foreground outline-none transition placeholder:text-subtle-foreground focus:border-brand/60 focus:ring-2 focus:ring-brand/20 [color-scheme:dark]";
const ghostBtn = "h-11 rounded-full border border-white/30 bg-transparent px-5 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-50";
const solidBtn = "h-11 rounded-full bg-white px-5 text-sm font-medium text-black hover:bg-white/90 disabled:opacity-50";

export function CalendarBoard() {
  const router = useRouter();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [form, setForm] = useState<Form | null>(null);

  const load = useCallback(async () => {
    const s = await api<{ user: { role: string } | null }>("/api/auth/session");
    if (!s.user) return router.replace("/");
    if (s.user.role !== "student") return router.replace("/coach/calendar");
    const r = await api<Resp>("/api/student/competitions");
    setData(r);
    setMonth((m) => m ?? { y: +r.today.slice(0, 4), m: +r.today.slice(5, 7) });
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch after paint
    load().catch((e) => setError(e instanceof Error ? e.message : "讀取失敗"));
  }, [load]);

  async function run(task: () => Promise<Resp>) {
    setBusy(true);
    setError(null);
    try {
      setData(await task());
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!form) return;
    const body = JSON.stringify({ name: form.name, date: form.date, time: form.time, location: form.location, notes: form.notes, remindDaysBefore: form.remind });
    const ok = await run(() =>
      form.id
        ? api<Resp>(`/api/student/competitions/${form.id}`, { method: "PUT", body })
        : api<Resp>("/api/student/competitions", { method: "POST", body }),
    );
    if (ok) setForm(null);
  }

  const byDate = useMemo(() => {
    const map = new Map<string, CompetitionView[]>();
    for (const c of data?.competitions ?? []) map.set(c.date, [...(map.get(c.date) ?? []), c]);
    return map;
  }, [data]);

  const cells = useMemo(() => {
    if (!month) return [];
    const first = new Date(Date.UTC(month.y, month.m - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(month.y, month.m, 0)).getUTCDate();
    const out: (string | null)[] = Array(lead).fill(null);
    for (let d = 1; d <= days; d++) out.push(`${month.y}-${pad(month.m)}-${pad(d)}`);
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);

  const shift = (n: number) =>
    setMonth((m) => {
      if (!m) return m;
      const t = m.y * 12 + (m.m - 1) + n;
      return { y: Math.floor(t / 12), m: (t % 12) + 1 };
    });

  const upcoming = (data?.competitions ?? []).filter((c) => c.daysLeft >= 0);
  const past = (data?.competitions ?? []).filter((c) => c.daysLeft < 0).reverse();
  const due = upcoming.filter((c) => c.dueToday);

  return (
    <PageEnter className="flex min-h-full flex-col">
      <AppHeader
        title="行事曆"
        meta={data ? `今天 ${data.today} · 即將比賽 ${upcoming.length} 場` : "比賽日期與提醒"}
        busy={busy}
        studentNav
        onLogout={() => void api("/api/auth/logout", { method: "POST" }).then(() => router.replace("/"))}
      />
      <main className="ios-stagger mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        {error ? <p className="text-sm text-destructive lg:col-span-2" role="alert">{error}</p> : null}
        {due.length ? (
          <section className="glass-card flex flex-wrap items-center gap-3 px-6 py-5 lg:col-span-2">
            <span className="text-xs font-medium tracking-[0.2em] text-brand uppercase">今日提醒</span>
            {due.map((c) => (
              <span key={c.id} className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-sm ${c.acknowledgedToday ? "border border-white/10 text-muted-foreground" : "border border-brand/50 text-brand-soft"}`}>
                ⏰ {c.name} · {c.dueLabel}
                {!c.acknowledgedToday ? (
                  <button type="button" disabled={busy} className="text-white underline underline-offset-4" onClick={() => void run(() => api<Resp>(`/api/student/competitions/${c.id}`, { method: "PUT", body: JSON.stringify({ acknowledge: true }) }))}>
                    知道了
                  </button>
                ) : " ✓"}
              </span>
            ))}
            <p className="w-full text-xs text-muted-foreground">教練也會在教練行事曆看到同一份提醒。</p>
          </section>
        ) : null}

        <section className="glass-card p-5 sm:p-8">
          <div className="mb-6 flex items-center justify-between">
            <button type="button" className="h-10 w-10 rounded-full border border-white/20 text-lg text-white hover:bg-white/10" onClick={() => shift(-1)} aria-label="上個月">‹</button>
            <h2 className="text-lg font-light tracking-[0.12em]">{month ? `${month.y} 年 ${month.m} 月` : ""}</h2>
            <button type="button" className="h-10 w-10 rounded-full border border-white/20 text-lg text-white hover:bg-white/10" onClick={() => shift(1)} aria-label="下個月">›</button>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] tracking-[0.2em] text-muted-foreground">
            {WEEK.map((w) => <div key={w} className="py-2">{w}</div>)}
          </div>
          <div key={month ? `${month.y}-${month.m}` : "x"} className="month-swap grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10">
            {cells.map((d, i) => {
              if (!d) return <div key={i} className="min-h-16 bg-black sm:min-h-28" />;
              const comps = byDate.get(d) ?? [];
              const isToday = d === data?.today;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setForm(comps[0] ? toForm(comps[0]) : empty(d))}
                  className={`relative flex min-h-16 flex-col items-start gap-1 bg-black p-1.5 text-sm text-muted-foreground transition-colors duration-300 hover:bg-white/[0.06] sm:min-h-28 sm:p-2.5 ${isToday ? "z-10 ring-1 ring-inset ring-white" : ""} ${comps.length ? "bg-brand/[0.07]" : ""}`}
                >
                  <span className={`tabular-nums ${isToday ? "font-medium text-white" : "font-light"}`}>{+d.slice(8)}</span>
                  {comps.map((c) => (
                    <span key={c.id} className="w-full truncate border-l-2 border-brand pl-1.5 text-left text-[10px] leading-4 text-brand-soft sm:text-xs">{c.name}</span>
                  ))}
                </button>
              );
            })}
          </div>
          <p className="mt-5 text-xs text-muted-foreground">點日期新增比賽；點有標記的日期可編輯。</p>
        </section>

        <aside className="grid content-start gap-6">
          {form ? (
            <section className="glass-card grid gap-4 p-6">
              <h2 className="text-xs font-medium tracking-[0.2em] text-brand uppercase">{form.id ? "編輯比賽" : "新增比賽"}</h2>
              <label className="grid gap-1.5 text-sm text-muted-foreground">比賽名稱 *<input className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="例：全國健力錦標賽" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1.5 text-sm text-muted-foreground">日期 *<input type="date" className={field} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
                <label className="grid gap-1.5 text-sm text-muted-foreground">時間<input type="time" className={field} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
              </div>
              <label className="grid gap-1.5 text-sm text-muted-foreground">地點<input className={field} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></label>
              <label className="grid gap-1.5 text-sm text-muted-foreground">備註<textarea className={`${field} h-20 py-2`} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="量級、過磅時間…" /></label>
              <div className="grid gap-1.5 text-sm text-muted-foreground">
                提醒（選手與教練）
                <div className="flex flex-wrap gap-2">
                  {REMIND_OPTIONS.map((n) => {
                    const on = form.remind.includes(n);
                    return (
                      <button key={n} type="button" onClick={() => setForm({ ...form, remind: on ? form.remind.filter((x) => x !== n) : [...form.remind, n] })}
                        className={`h-9 rounded-full border px-3.5 text-sm ${on ? "border-white bg-white text-black" : "border-white/20 text-muted-foreground hover:border-white/50"}`}>
                        {n === 0 ? "當天" : `前 ${n} 天`}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" disabled={busy} onClick={() => void save()} className={`${solidBtn} flex-1`}>儲存</button>
                <button type="button" onClick={() => setForm(null)} className={ghostBtn}>取消</button>
                {form.id ? (
                  <button type="button" disabled={busy} className="h-11 rounded-full px-4 text-sm text-destructive hover:bg-destructive/10"
                    onClick={() => { if (confirm("確定刪除這場比賽？")) void run(() => api<Resp>(`/api/student/competitions/${form.id}`, { method: "DELETE" })).then((ok) => ok && setForm(null)); }}>
                    刪除
                  </button>
                ) : null}
              </div>
            </section>
          ) : (
            <button type="button" onClick={() => setForm(empty(data?.today ?? ""))} className="h-12 rounded-full border border-white/30 text-sm tracking-wide text-white hover:bg-white/10">＋ 新增比賽</button>
          )}
          <section className="glass-card p-6">
            <h2 className="mb-4 text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">即將到來</h2>
            {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">還沒有比賽，點「新增比賽」填寫。</p> : null}
            <ul className="grid gap-3">
              {upcoming.map((c) => <Row key={c.id} c={c} onEdit={() => setForm(toForm(c))} />)}
            </ul>
            {past.length ? (
              <>
                <h3 className="mt-6 mb-3 text-xs tracking-[0.2em] text-muted-foreground uppercase">已結束</h3>
                <ul className="grid gap-2 opacity-60">{past.map((c) => <Row key={c.id} c={c} onEdit={() => setForm(toForm(c))} />)}</ul>
              </>
            ) : null}
          </section>
        </aside>
      </main>
    </PageEnter>
  );
}

function toForm(c: CompetitionView): Form {
  return { id: c.id, name: c.name, date: c.date, time: c.time ?? "", location: c.location ?? "", notes: c.notes ?? "", remind: c.remindDaysBefore };
}

export function Row({ c, onEdit, who }: { c: CompetitionView; onEdit?: () => void; who?: string }) {
  return (
    <li>
      <button type="button" onClick={onEdit} className="w-full rounded-lg border border-white/10 px-4 py-3 text-left transition-colors duration-300 hover:border-white/30 hover:bg-white/[0.04]">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium">{who ? `${who} · ` : ""}{c.name}</span>
          <span className="shrink-0 text-sm text-brand">
            {c.daysLeft === 0 ? "今天" : c.daysLeft > 0 ? `還有 ${c.daysLeft} 天` : `${-c.daysLeft} 天前`}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {c.date}{c.time ? ` ${c.time}` : ""}{c.location ? ` · ${c.location}` : ""} · 提醒 {c.remindDaysBefore.map((n) => (n === 0 ? "當天" : `T-${n}`)).join("／") || "無"}
        </p>
        {c.dueToday ? <span className="mt-2 inline-block rounded-full border border-brand/50 px-2.5 text-xs text-brand-soft">⏰ {c.dueLabel}</span> : null}
        {c.notes ? <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p> : null}
      </button>
    </li>
  );
}
