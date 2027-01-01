"use client";

import { useState } from "react";
import { Card, ErrorList, inputCls, Skeleton } from "@/components/shell";
import { sendOrQueue } from "@/lib/outbox";
import { todayTaipei } from "@/lib/dates";
import { api, ApiError, useRemote } from "@/lib/client";
import { areaLabel, PAIN_AREAS, PERSIST_DAYS, SIDE_LABEL, type PersistentPain } from "@/lib/pain";
import type { PainArea, PainReport, PainSide } from "@/lib/types";

interface PainData { reports: PainReport[]; persistent: PersistentPain[]; today: string }
const fmtD = (d: string) => d.slice(5).replace("-", "/");
/** 程度標示：克制黑白與信號橘，不靠刺眼大彩塊 */
const levelCls = (n: number) =>
  n >= 7
    ? "border border-[var(--accent)]/45 bg-[var(--accent-soft)] text-[var(--accent)]"
    : n >= 4
      ? "border border-[var(--border-control-strong)] bg-[var(--surface-control)] text-[var(--text-primary)]"
      : "border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]";

function usePain(studentId?: string) {
  const q = studentId ? `?studentId=${studentId}` : "";
  return useRemote(() => api<PainData>(`/api/pain${q}`), `pain|${studentId ?? "me"}`);
}

/** 學員：回報身體不適（RB-16 混合方向 1px 細線區段，不與主動作搶焦點）。 */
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
      const date = todayTaipei();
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
    <section className="border-t border-[var(--rule)] pt-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">身體不適回報</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            不適影響動作就記一下，連續 {PERSIST_DAYS} 天會提醒教練。
          </p>
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => { setOpen(true); setMsg(""); }}
            className="rb-touch-btn shrink-0 px-3.5 text-xs font-medium"
          >
            ＋ 回報
          </button>
        )}
      </div>

      {msg && <p className="mt-2.5 text-xs font-medium text-[var(--text-primary)]">{msg}</p>}
      {data?.persistent.map((p) => (
        <p key={`${p.area}${p.side}`} className="mt-2.5 flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          <span>{p.label}已經不舒服 {p.days} 天，教練會收到提醒。</span>
        </p>
      ))}

      {open && (
        <div className="mt-4 space-y-4">
          <div>
            <p className="rb-kicker mb-2">部位</p>
            <div className="grid grid-cols-5 gap-2">
              {PAIN_AREAS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={area === a.key}
                  onClick={() => { setArea(a.key); if (!a.sided) setSide(null); }}
                  className={`min-h-11 rounded-[12px] border px-1 text-xs font-medium transition ${
                    area === a.key
                      ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          {def?.sided && (
            <div>
              <p className="rb-kicker mb-2">哪一邊</p>
              <div className="grid grid-cols-3 gap-2">
                {(["L", "R", "both"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={side === s}
                    onClick={() => setSide(s)}
                    className={`min-h-11 rounded-[12px] border text-xs font-medium transition ${
                      side === s
                        ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                        : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {SIDE_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          )}
          {area && (
            <div>
              <p className="rb-kicker mb-2">程度（1 輕微 至 10 劇痛）</p>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={level === n}
                    onClick={() => setLevel(n)}
                    className={`h-11 rounded-[12px] border font-mono text-sm font-medium tabular-nums transition ${
                      level === n
                        ? "border-transparent bg-[var(--rpe-selected-bg)] font-bold text-[var(--rpe-selected-text)]"
                        : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          {area && (
            <input
              className={inputCls}
              placeholder="補充（選填）：例如蹲到底才會痛"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={submit}
              disabled={busy || !area || !level || (!!def?.sided && !side)}
              className="btn-primary min-h-12 flex-1 rounded-[14px] text-sm font-semibold disabled:opacity-45"
            >
              {busy ? "送出中…" : "送出回報"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rb-touch-btn min-h-12 rounded-[14px] px-4 text-sm font-medium"
            >
              取消
            </button>
          </div>
          <ErrorList message={err} />
          <p className="text-[11px] text-[var(--text-muted)]">劇烈疼痛、腫脹、麻木或受傷，請先停止訓練並就醫。</p>
        </div>
      )}

      {!data ? (error ? <p className="mt-2 text-xs text-[var(--text-muted)]">{error}</p> : null) : data.reports.length > 0 && (
        <div className="mt-3.5 border-t border-[var(--rule)] pt-2.5">
          <p className="rb-kicker">{todays.length ? "今天與近 4 週" : "近 4 週"}回報</p>
          <ul className="mt-1 divide-y divide-[var(--rule)] text-sm">
            {data.reports.slice(0, 12).map((r) => (
              <li key={r.id} className="flex min-h-11 items-center justify-between gap-2 py-2">
                <span className="min-w-0 text-[13.5px] text-[var(--text-primary)]">
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{fmtD(r.date)}</span>
                  <span className="ml-2.5">{areaLabel(r.area, r.side)}</span>
                  <span className={`ml-2 rounded-[8px] px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${levelCls(r.level)}`}>
                    {r.level}/10
                  </span>
                  {r.note && <span className="ml-2 text-xs text-[var(--text-muted)]">{r.note}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => remove(r.id)}
                  className="min-h-9 shrink-0 px-2 text-xs text-[var(--text-muted)] hover:text-[var(--accent)]"
                  aria-label={`刪除 ${fmtD(r.date)} ${areaLabel(r.area, r.side)}`}
                >
                  刪除
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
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
