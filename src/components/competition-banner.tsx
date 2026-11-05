"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { CompetitionView } from "@/lib/calendar/competitions";

/** 今日課表上方：最近的比賽倒數與到期提醒。 */
export function CompetitionBanner() {
  const [list, setList] = useState<CompetitionView[] | null>(null);
  useEffect(() => {
    api<{ competitions: CompetitionView[] }>("/api/student/competitions")
      .then((r) => setList(r.competitions.filter((c) => c.daysLeft >= 0)))
      .catch(() => setList([]));
  }, []);
  if (!list || list.length === 0) return null;
  const next = list[0];
  const due = list.filter((c) => c.dueToday && !c.acknowledgedToday);
  return (
    <Link href="/student/calendar" className="glass-card block px-5 py-4 lg:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">🏆 {next.name}</span>
        <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-sm font-semibold text-brand">
          {next.daysLeft === 0 ? "就是今天！" : `還有 ${next.daysLeft} 天`}
        </span>
        <span className="text-sm text-muted-foreground">
          {next.date}
          {next.time ? ` ${next.time}` : ""}
          {next.location ? ` · ${next.location}` : ""}
        </span>
      </div>
      {due.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {due.map((c) => (
            <span key={c.id} className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning">
              ⏰ 提醒：{c.name}（{c.dueLabel}）
            </span>
          ))}
        </div>
      ) : null}
    </Link>
  );
}
