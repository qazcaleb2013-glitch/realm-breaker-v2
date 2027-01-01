"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, inputCls, Skeleton } from "@/components/shell";
import { sendOrQueue } from "@/lib/outbox";
import { todayTaipei } from "@/lib/dates";
import { api, ApiError, useRemote } from "@/lib/client";
import { areaLabel, PAIN_AREAS, PERSIST_DAYS, SIDE_LABEL, type PersistentPain } from "@/lib/pain";
import type { PainArea, PainReport, PainSide } from "@/lib/types";

interface PainData { reports: PainReport[]; persistent: PersistentPain[]; today: string }
const fmtD = (d: string) => d.slice(5).replace("-", "/");
/** 程度顏色：1 至 3 輕、4 至 6 中、7 至 10 重（用深淺區分，不只靠顏色） */
const levelCls = (n: number) => (n >= 7 ? "bg-brand text-white" : n >= 4 ? "bg-amber-50 text-warn" : "bg-bg text-ink");

function usePain(studentId?: string) {
  const q = studentId ? `?studentId=${studentId}` : "";
  return useRemote(() => api<PainData>(`/api/pain${q}`), `pain|${studentId ?? "me"}`);
}

/** 學員：回報身體不適。選部位 → 左右 → 程度，按送出。 */
export function PainReportCard() {
  const { data, error, reload } = usePain();
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState<PainArea | null>(null);
  const [side, setSide] = useState<PainSide | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const def = PAIN_AREAS.find((a) => a.key === area);

  async function submit() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const date = todayTaipei(); // 帶上日期：晚一點補送時，仍算在今天
      const r = await sendOrQueue({ key: `pain:${date}:${area}:${side ?? ""}`, method: "POST", url: "/api/pain", body: { area, side, level, note, date } });
      setMsg(r.queued ? "已存在手機，連上網路後自動送出給教練。" : "已送出，教練看得到。");
      setArea(null); setSide(null); setLevel(null); setNote(""); setOpen(false);
      reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : "送出失敗，請再試一次"); }
    setBusy(false);
  }
  async function remove(id: string) {
    try { await api(`/api/pain?id=${id}`, { method: "DELETE" }); reload(); } catch { /* 略過 */ }
  }

  const today = data?.today;
  const todays = data?.reports.filter((r) => r.date === today) ?? [];
  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-bold">身體不適回報</h2>
          <p className="text-xs text-muted">哪裡痛、痠到影響動作就記一下。連續 {PERSIST_DAYS} 天會提醒教練。</p>
        </div>
        {!open && <Btn variant="ghost" onClick={() => { setOpen(true); setMsg(""); }} className="shrink-0">＋ 回報</Btn>}
      </div>
      {msg && <p className="mt-2 text-sm text-ok">{msg}</p>}
      {data?.persistent.map((p) => (
        <p key={`${p.area}${p.side}`} className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-warn">{p.label}已經不舒服 {p.days} 天，教練會收到提醒。</p>
      ))}

      {open && (
        <div className="mt-3 space-y-3">
          <div>
            <p className="mb-1 text-xs text-muted">部位</p>
            <div className="grid grid-cols-5 gap-1.5">
              {PAIN_AREAS.map((a) => (
                <button key={a.key} type="button" aria-pressed={area === a.key} onClick={() => { setArea(a.key); if (!a.sided) setSide(null); }}
                  className={`min-h-11 rounded-lg border px-1 text-sm ${area === a.key ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{a.label}</button>
              ))}
            </div>
          </div>
          {def?.sided && (
            <div>
              <p className="mb-1 text-xs text-muted">哪一邊</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(["L", "R", "both"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}
                    className={`min-h-11 rounded-lg border text-sm ${side === s ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{SIDE_LABEL[s]}</button>
                ))}
              </div>
            </div>
          )}
          {area && (
            <div>
              <p className="mb-1 text-xs text-muted">程度（1 = 有一點感覺，10 = 非常痛）</p>
              <div className="grid grid-cols-5 gap-1.5">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" aria-pressed={level === n} onClick={() => setLevel(n)}
                    className={`h-11 rounded-lg border text-sm font-semibold tabular-nums ${level === n ? "border-transparent btn-primary text-white" : "border-line bg-card"}`}>{n}</button>
                ))}
              </div>
            </div>
          )}
          {area && (
            <input className={inputCls} placeholder="補充（選填）：例如蹲到底才會痛" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          )}
          <div className="flex gap-2">
            <Btn onClick={submit} disabled={busy || !area || !level || (!!def?.sided && !side)} className="min-h-11 flex-1">{busy ? "送出中…" : "送出"}</Btn>
            <Btn variant="ghost" onClick={() => setOpen(false)} className="min-h-11">取消</Btn>
          </div>
          <ErrorList message={err} />
          <p className="text-[11px] text-muted">劇烈疼痛、腫脹、麻木或受傷，請先停止訓練並就醫。</p>
        </div>
      )}

      {!data ? (error ? <p className="mt-2 text-sm text-muted">{error}</p> : <Skeleton rows={1} />) : data.reports.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          <p className="text-xs text-muted">{todays.length ? "今天與近 4 週" : "近 4 週"}的回報</p>
          <ul className="mt-1 divide-y divide-line text-sm">
            {data.reports.slice(0, 12).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <span className="text-muted tabular-nums">{fmtD(r.date)}</span>　{areaLabel(r.area, r.side)}
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${levelCls(r.level)}`}>{r.level}/10</span>
                  {r.note && <span className="ml-2 text-xs text-muted">{r.note}</span>}
                </span>
                <button type="button" onClick={() => remove(r.id)} className="shrink-0 text-xs text-muted hover:text-brand" aria-label={`刪除 ${fmtD(r.date)} ${areaLabel(r.area, r.side)}`}>刪除</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** 教練：這位學員近 4 週的不適回報，按部位整理成時間軸。 */
export function PainView({ studentId }: { studentId: string }) {
  const { data } = usePain(studentId);
  if (!data) return <Skeleton rows={1} />;
  if (data.reports.length === 0) return <Card><h2 className="font-bold">身體不適</h2><p className="mt-1 text-sm text-muted">近 4 週沒有回報。</p></Card>;
  const groups = new Map<string, PainReport[]>();
  for (const r of data.reports) { const k = areaLabel(r.area, r.side); groups.set(k, [...(groups.get(k) ?? []), r]); }
  return (
    <Card>
      <h2 className="font-bold">身體不適（近 4 週）</h2>
      {data.persistent.map((p) => (
        <p key={`${p.area}${p.side}`} className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-warn">
          {p.label}連續不適 {p.days} 天，最近 {p.lastLevel}/10（最高 {p.maxLevel}）{p.trend === "better" ? "，在好轉" : p.trend === "worse" ? "，在變嚴重" : ""}
          {p.exercises.length > 0 && <span className="block text-xs">近一週做過：{p.exercises.join("、")}</span>}
        </p>
      ))}
      <ul className="mt-2 space-y-2">
        {[...groups.entries()].map(([label, rows]) => (
          <li key={label} className="text-sm">
            <p className="font-medium">{label}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {[...rows].reverse().map((r) => (
                <span key={r.id} title={r.note} className={`rounded px-1.5 py-0.5 text-xs tabular-nums ${levelCls(r.level)}`}>{fmtD(r.date)}・{r.level}</span>
              ))}
            </div>
            {rows.some((r) => r.note) && <p className="mt-0.5 text-xs text-muted">{rows.filter((r) => r.note).map((r) => `${fmtD(r.date)} ${r.note}`).join("；")}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
