"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { nextCompetition } from "@/lib/competitions";
import { LIFT_NAME } from "@/lib/attempts";
import { todayTaipei } from "@/lib/dates";
import { goalProgress } from "@/lib/goal";
import type { WeekPoint } from "@/lib/analytics";
import type { Competition } from "@/lib/types";

/** 下一場比賽的目標進度（在比賽設定裡填目標才會出現）。 */
export function GoalCard({ studentId }: { studentId?: string }) {
  const q = studentId ? `?studentId=${studentId}` : "";
  const { data: comps } = useRemote(() => api<{ competitions: Competition[] }>(`/api/competitions${q}`), `comp|${studentId ?? "me"}`);
  const { data: prog } = useRemote(() => api<{ weeks: WeekPoint[] }>(`/api/student/progress${q}`), `prog|${studentId ?? "me"}`);
  const c = comps ? nextCompetition(comps.competitions, todayTaipei()) : null;
  const g = c && prog ? goalProgress(c, prog.weeks) : null;
  if (!c || !g) return null;
  return (
    <Card>
      <div className="flex items-baseline justify-between"><h2 className="font-bold">比賽目標</h2><span className="text-xs text-muted">{c.name}・目標 {g.goal} kg</span></div>
      <div className="mt-2 flex items-end justify-between"><span className="text-xs text-muted">目前估計</span><span className="text-3xl font-extrabold">{g.current}</span></div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${g.pct >= 100 ? "bg-ok" : "bg-brand"}`} style={{ width: `${g.pct}%` }} /></div>
      <p className="mt-1 text-xs text-muted">{g.current >= g.goal ? "已達到目標 ✓" : `還差 ${Math.round((g.goal - g.current) * 10) / 10} kg`}</p>
      <ul className="mt-2 divide-y divide-line text-sm">
        {g.lifts.map((l) => (
          <li key={l.lift} className="flex justify-between py-1.5"><span>{LIFT_NAME[l.lift]}</span><span>{l.current ?? "－"} / 目標 <b>{l.goal}</b></span></li>
        ))}
      </ul>
      <p className="text-[11px] text-muted">目前估計＝最近 4 週最好的估計 1RM。</p>
    </Card>
  );
}
