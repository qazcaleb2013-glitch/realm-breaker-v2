"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { PageEnter } from "@/components/page-enter";
import { Row } from "@/components/calendar-board";
import { CoachNav } from "@/components/coach-nav";
import { CoachStudents } from "@/components/coach-students";
import { api } from "@/lib/api-client";
import type { CompetitionView } from "@/lib/calendar/competitions";

type Resp = {
  today: string;
  students: { studentId: string; name: string; competitions: CompetitionView[] }[];
  due: { count: number; items: { competitionId: string; message: string; label: string }[] };
};

type Mark = { c: CompetitionView; who: string };

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const pad = (n: number) => String(n).padStart(2, "0");

export function CoachCalendar() {
  const router = useRouter();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    api<Resp>("/api/coach/competitions")
      .then((r) => {
        setData(r);
        setMonth((m) => m ?? { y: +r.today.slice(0, 4), m: +r.today.slice(5, 7) });
      })
      .catch((e) => {
        if (e instanceof Error && /登入|權限|教練/.test(e.message)) router.replace("/");
        else setError(e instanceof Error ? e.message : "讀取失敗");
      });
  }, [router]);

  const all = useMemo(
    () =>
      (data?.students ?? [])
        .flatMap((s) => s.competitions.map((c) => ({ c, who: s.name })))
        .sort((a, b) => a.c.date.localeCompare(b.c.date) || a.who.localeCompare(b.who)),
    [data],
  );

  const byDate = useMemo(() => {
    const map = new Map<string, Mark[]>();
    for (const item of all) map.set(item.c.date, [...(map.get(item.c.date) ?? []), item]);
    return map;
  }, [all]);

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

  const upcoming = all.filter(({ c }) => c.daysLeft >= 0);
  const past = all.filter(({ c }) => c.daysLeft < 0).reverse();
  const dayMarks = selected ? (byDate.get(selected) ?? []) : [];

  return (
    <PageEnter className="flex min-h-full flex-col">
      <AppHeader
        title="教練行事曆"
        meta={data ? `今天 ${data.today} · 學員比賽 ${all.length} 場` : "教練"}
        busy={false}
        onLogout={() => void api("/api/auth/logout", { method: "POST" }).then(() => router.replace("/"))}
      />
      <main className="ios-stagger mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="lg:col-span-2">
          <CoachNav />
        </div>
        <CoachStudents />
        {error ? <p className="text-sm text-destructive lg:col-span-2" role="alert">{error}</p> : null}

        {data && data.due.count > 0 ? (
          <section className="glass-card flex flex-wrap items-center gap-3 px-6 py-5 lg:col-span-2">
            <span className="text-xs font-medium tracking-[0.2em] text-brand uppercase">今日提醒（{data.due.count}）</span>
            {data.due.items.map((d) => (
              <span key={d.competitionId} className="inline-flex items-center gap-2 rounded-full border border-brand/50 px-3.5 py-1 text-sm text-brand-soft">
                ⏰ {d.label} · {d.message}
              </span>
            ))}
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
              const marks = byDate.get(d) ?? [];
              const isToday = d === data?.today;
              const isSelected = d === selected;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelected((cur) => (cur === d ? null : d))}
                  className={`relative flex min-h-16 flex-col items-start gap-1 bg-black p-1.5 text-sm text-muted-foreground transition-colors duration-300 hover:bg-white/[0.06] sm:min-h-28 sm:p-2.5 ${isToday ? "z-10 ring-1 ring-inset ring-white" : ""} ${marks.length ? "bg-brand/[0.07]" : ""} ${isSelected ? "bg-white/[0.08]" : ""}`}
                >
                  <span className={`tabular-nums ${isToday ? "font-medium text-white" : "font-light"}`}>{+d.slice(8)}</span>
                  {marks.map(({ c, who }) => (
                    <span key={c.id} className="w-full truncate border-l-2 border-brand pl-1.5 text-left text-[10px] leading-4 text-brand-soft sm:text-xs">
                      {who} · {c.name}
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
          <p className="mt-5 text-xs text-muted-foreground">點有標記的日期可在右側查看學員比賽詳情（唯讀）。</p>
        </section>

        <aside className="grid content-start gap-6">
          {selected ? (
            <section className="glass-card grid gap-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-medium tracking-[0.2em] text-brand uppercase">日期詳情 · {selected}</h2>
                <button type="button" onClick={() => setSelected(null)} className="h-9 rounded-full border border-white/30 px-4 text-sm text-white hover:bg-white/10">關閉</button>
              </div>
              {dayMarks.length === 0 ? (
                <p className="text-sm text-muted-foreground">這天沒有學員比賽。</p>
              ) : (
                <ul className="grid gap-3">{dayMarks.map(({ c, who }) => <Row key={c.id} c={c} who={who} />)}</ul>
              )}
            </section>
          ) : null}

          {data && data.due.count === 0 ? (
            <section className="glass-card p-6">
              <h2 className="mb-4 text-xs font-medium tracking-[0.2em] text-brand uppercase">今日提醒（0）</h2>
              <p className="text-sm text-muted-foreground">今天沒有到期提醒。</p>
            </section>
          ) : null}

          <section className="glass-card p-6">
            <h2 className="mb-4 text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">所有學員即將比賽</h2>
            {data && upcoming.length === 0 ? <p className="text-sm text-muted-foreground">學員尚未填寫比賽。</p> : null}
            <ul className="grid gap-3">{upcoming.map(({ c, who }) => <Row key={c.id} c={c} who={who} />)}</ul>
            {past.length ? (
              <>
                <h3 className="mt-6 mb-3 text-xs tracking-[0.2em] text-muted-foreground uppercase">已結束</h3>
                <ul className="grid gap-2 opacity-60">{past.map(({ c, who }) => <Row key={c.id} c={c} who={who} />)}</ul>
              </>
            ) : null}
          </section>
        </aside>
      </main>
    </PageEnter>
  );
}
