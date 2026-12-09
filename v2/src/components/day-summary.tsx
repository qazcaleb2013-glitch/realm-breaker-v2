"use client";

import { useState } from "react";
import { Btn } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { sendOrQueue } from "@/lib/outbox";
import type { DaySummary } from "@/lib/day-summary";

const FEELINGS = ["😫", "😐", "🙂", "💪", "🔥"];

/** 按「完成這天」後跳出的當天總結。 */
export function DaySummaryOverlay({ dayId, onClose }: { dayId: string; onClose: () => void }) {
  const { data } = useRemote(() => api<{ summary: DaySummary }>(`/api/student/day-summary?dayId=${dayId}`), dayId);
  const [feeling, setFeeling] = useState<number | null>(null);
  const [srpe, setSrpe] = useState<number | null>(null);
  const [mins, setMins] = useState<string | null>(null);
  const saveLoad = (body: Record<string, number>) => void sendOrQueue({ key: `day-summary:${dayId}:${Object.keys(body).sort().join("+")}`, method: "PUT", url: "/api/student/day-summary", body: { dayId, ...body } }).catch(() => undefined);
  const s = data?.summary;
  const pick = (f: number) => { setFeeling(f); void sendOrQueue({ key: `day-summary:${dayId}:feeling`, method: "PUT", url: "/api/student/day-summary", body: { dayId, feeling: f } }).catch(() => undefined); };
  const diff = s && s.prevVolumeKg ? Math.round(((s.volumeKg - s.prevVolumeKg) / s.prevVolumeKg) * 100) : null;
  const chosen = feeling ?? s?.feeling ?? null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-bg p-4 shadow-xl">
        <h2 className="text-xl font-bold">{s ? `${s.label} 完成 💪` : "完成 💪"}</h2>
        {!s ? <p className="py-6 text-center text-muted">整理中…</p> : (
          <>
            <div className="mt-3 rounded-xl border border-line bg-card p-3">
              <p className="text-xs text-muted">今天總訓練量（正式組）</p>
              <p className="text-3xl font-extrabold">{s.volumeKg.toLocaleString()} kg</p>
              {diff !== null && <p className={`text-xs ${diff >= 0 ? "text-ok" : "text-muted"}`}>{diff >= 0 ? "▲" : "▼"} 比上週同一天{diff >= 0 ? "多" : "少"} {Math.abs(diff)}%</p>}
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <Tile label="正式組" value={`${s.workingSets} 組`} />
                <Tile label="平均 RPE" value={s.avgRpe === null ? "－" : String(s.avgRpe)} />
                <Tile label="時長" value={s.minutes === null ? "－" : `${s.minutes} 分`} />
                <Tile label="新紀錄" value={s.records.length ? s.records.map((r) => `${r.exercise} ${r.loadKg}×${r.reps}`).join("、") : "－"} brand={s.records.length > 0} />
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-line bg-card p-3">
              <p className="text-xs text-muted">本週進度</p>
              <div className="mt-2 flex gap-1.5">{Array.from({ length: s.week.total }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < s.week.done ? "bg-brand" : "bg-line"}`} />)}</div>
              <p className="mt-1.5 text-xs text-muted">{s.week.done} / {s.week.total} 天{s.week.next ? `　下一堂 ${s.week.next}` : "　這週完成了！"}</p>
            </div>
            <div className="mt-3 rounded-xl border border-line bg-card p-3">
              <p className="text-xs text-muted">今天感覺如何？（教練會看到）</p>
              <div className="mt-2 flex justify-between">
                {FEELINGS.map((f, i) => (
                  <button key={f} onClick={() => pick(i + 1)} aria-label={`感覺 ${i + 1}`}
                    className={`rounded-full p-1.5 text-3xl transition ${chosen === i + 1 ? "scale-110 bg-brand-soft" : chosen ? "opacity-40" : ""}`}>{f}</button>
                ))}
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-line bg-card p-3">
              <p className="text-xs text-muted">整堂課有多累？（1 很輕鬆・10 極限）</p>
              <div className="mt-2 grid grid-cols-10 gap-1">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                  const on = (srpe ?? s.sessionRpe ?? null) === n;
                  return <button key={n} type="button" aria-label={`整堂課 ${n}`} onClick={() => { setSrpe(n); const m = Number(mins ?? s.sessionMinutes ?? s.minutes ?? 0); saveLoad({ sessionRpe: n, ...(m > 0 ? { sessionMinutes: m } : {}) }); }}
                    className={`rounded-md border py-1.5 text-sm font-bold ${on ? "border-brand bg-brand text-white" : "border-line bg-bg"}`}>{n}</button>;
                })}
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm">
                時長
                <input className="w-20 rounded-md border border-line bg-bg px-2 py-1 text-center" inputMode="numeric" value={mins ?? String(s.sessionMinutes ?? s.minutes ?? "")}
                  onChange={(e) => setMins(e.target.value)} onBlur={() => { const m = Number(mins); if (m > 0) saveLoad({ sessionMinutes: m }); }} />
                分鐘
              </label>
            </div>
          </>
        )}
        <Btn onClick={onClose} className="mt-4 w-full">回到課表</Btn>
      </div>
    </div>
  );
}

function Tile({ label, value, brand }: { label: string; value: string; brand?: boolean }) {
  return <div className="rounded-lg bg-bg p-2"><p className="text-[11px] text-muted">{label}</p><p className={`font-bold ${brand ? "text-brand" : ""}`}>{value}</p></div>;
}
