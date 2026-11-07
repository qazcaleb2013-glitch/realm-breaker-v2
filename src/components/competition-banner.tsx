"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { CompetitionView } from "@/lib/calendar/competitions";

/** 標題卡裡的比賽倒數。沒有比賽就不佔位。 */
export function CompetitionCountdown() {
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
    <div className="mt-2 grid gap-1">
      <p className="text-[12px] text-muted-foreground">
        {next.name}
        {" · "}
        {next.daysLeft === 0 ? "今天比賽" : `倒數 ${next.daysLeft} 天`}
      </p>
      {due.map((c) => (
        <p key={c.id} className="text-[12px] text-destructive">
          提醒 · {c.name} · {c.dueLabel}
        </p>
      ))}
    </div>
  );
}
