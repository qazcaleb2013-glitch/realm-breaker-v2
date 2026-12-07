"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { VideoToggle } from "@/components/video";
import { api, useRemote } from "@/lib/client";
import { effortLabel, targetLabel } from "@/lib/effort";
import type { ExecDay, ExecItem } from "@/lib/execution";
import type { Effort } from "@/lib/types";

const FACES = ["", "😫", "😕", "😐", "🙂", "🔥"];
const STATUS = { done: ["已完成", "text-ok"], todo: ["還沒做完", "text-warn"], skipped: ["這天沒練", "text-muted"] } as const;
const kg = (n: number) => Math.round(n * 100) / 100;
const clock = (iso: string) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(11, 16);

function ItemRow({ it }: { it: ExecItem }) {
  const eff = it.planned.effort as Effort;
  const need = it.planned.sets;
  const short = it.done < need;
  const range = it.planned.loadMax > it.planned.loadMin ? `　區間 ${kg(it.planned.loadMin)}–${kg(it.planned.loadMax)} kg` : "";
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-medium ${it.isMain ? "text-brand" : ""}`}>{it.exercise}</span>
        <span className={`font-mono text-xs tabular-nums ${it.done >= need ? "text-ok" : it.done ? "text-warn" : "text-muted"}`}>{it.done}/{need} 組</span>
      </div>
      <p className="text-xs text-muted">排的：{it.planned.sets}×{it.planned.reps}　{targetLabel(eff, it.planned.targetRpe, it.planned.targetRir)}{range}</p>
      {it.sets.length === 0
        ? <p className="mt-1 text-xs text-muted">{short ? "還沒有紀錄" : ""}</p>
        : (
          <ul className="mt-1 space-y-0.5 font-mono text-[13px] tabular-nums">
            {it.sets.map((s, i) => {
              const over = s.working && eff === "rpe" && s.rpe > it.planned.targetRpe + 0.25;
              return (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3">
                  <span className="w-5 text-muted">{s.working ? s.setNo : "熱"}</span>
                  <span>{kg(s.kg)} kg × {s.reps}</span>
                  <span className={over ? "font-semibold text-brand" : ""}>{effortLabel(eff, { rpe: s.rpe, rir: s.rir, mrs: s.mrs })}</span>
                  <span className="text-[11px] text-muted">{clock(s.at)}{s.test ? "・測試組" : ""}{s.substitute ? `・替代：${s.substitute}` : ""}</span>
                  {s.note && <span className="w-full pl-8 font-sans text-xs text-muted">📝 {s.note}</span>}
                </li>
              );
            })}
          </ul>
        )}
      {it.planned.note && <p className="mt-1 text-xs text-muted">教練備註：{it.planned.note}</p>}
      {it.openAdjustments > 0 && <p className="mt-1 text-xs text-brand">{it.openAdjustments} 筆調整待你回覆</p>}
      {it.videos.map((v) => <div key={v.id} className="mt-1"><VideoToggle id={v.id} label={`▶ 影片：${v.label}`} /></div>)}
    </li>
  );
}

function DayCard({ d, open, onToggle }: { d: ExecDay; open: boolean; onToggle: () => void }) {
  const [label, tone] = STATUS[d.status];
  const pct = d.setsPlanned ? Math.round((d.setsDone / d.setsPlanned) * 100) : 0;
  return (
    <Card className="!p-0">
      <button type="button" onClick={onToggle} className="block w-full px-4 py-3 text-left">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-bold">{d.title || "（沒有標題）"}<span className="ml-2 text-xs font-normal text-muted">第 {d.weekNo} 週・{d.date.slice(5)}</span></span>
          <span className={`shrink-0 text-xs font-medium ${tone}`}>{label}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full ${d.status === "done" ? "bg-ok" : "bg-brand"}`} style={{ width: `${pct}%` }} /></div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted">
          <span className="font-mono tabular-nums">{d.setsDone}/{d.setsPlanned} 組</span>
          <span>
            {d.feeling ? `感覺 ${FACES[d.feeling]}` : ""}
            {d.sessionRpe ? `　整堂 RPE ${d.sessionRpe}` : ""}
            {d.sessionMinutes ? `　${d.sessionMinutes} 分` : ""}
            {d.doneOn && d.doneOn !== d.date ? `　${d.doneOn.slice(5)} 完成` : ""}
          </span>
        </div>
      </button>
      {open && (
        <div className="border-t border-line px-4 pb-3">
          {d.studentNote && <p className="mt-2 rounded-md bg-bg p-2 text-sm">學員筆記：{d.studentNote}</p>}
          <ul className="divide-y divide-line">{d.items.map((it) => <ItemRow key={it.id} it={it} />)}</ul>
        </div>
      )}
    </Card>
  );
}

/** 教練：這位學員每一天的課表執行情況。點一天展開看每組實際做了什麼。最新在前。 */
export function ExecutionView({ studentId }: { studentId: string }) {
  const { data, error } = useRemote(() => api<{ days: ExecDay[] }>(`/api/coach/execution?studentId=${studentId}`), `exec|${studentId}`);
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  if (!data) return <p className="py-6 text-center text-muted">{error || "讀取中…"}</p>;
  if (!data.days.length) return <Card className="text-center text-muted">這位學員還沒有排課。</Card>;
  // 有做過的天（最新在前）排上面；還沒開始的天排在後面（照課表順序）
  const active = (d: ExecDay) => d.status !== "todo" || d.items.some((i) => i.sets.length > 0);
  const days = [...data.days.filter(active), ...data.days.filter((d) => !active(d)).reverse()];
  const latest = days[0];
  const open = openId === undefined ? latest.id : openId;
  const done = data.days.filter((d) => d.status === "done").length;
  return (
    <div className="space-y-2">
      <p className="px-1 text-xs text-muted">共 {data.days.length} 天課，{done} 天已完成・點一天看每組實際做了什麼（紅字＝RPE 比目標高）</p>
      {days.map((d) => <DayCard key={d.id} d={d} open={open === d.id} onToggle={() => setOpenId(open === d.id ? null : d.id)} />)}
    </div>
  );
}
