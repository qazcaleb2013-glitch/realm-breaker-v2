"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { CURVE_STATUS_LABEL, LIFT_LABEL, type CurveReport, type CurveStatus, type LiftCurve } from "@/lib/progression-curve";
import { MODE_LABEL, profileText, setsText } from "@/lib/progression-mode";

const TONE: Record<CurveStatus, string> = {
  on_track: "border border-ok/35 bg-ok/15 text-ok",
  room: "border border-warn/40 bg-warn/15 text-warn",
  over: "border border-[#ef4444]/45 bg-[#ef4444]/15 text-danger",
  fatigue: "border border-[#ef4444]/45 bg-[#ef4444]/15 text-danger",
  stall: "border border-line bg-sub text-muted",
  no_data: "border border-line bg-sub text-muted",
};
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/**
 * 教練排課頁：上週每一項的最大／平均強度、是否在推進曲線上、推進後的反應、下週頂組建議。
 * 只是看法，下週推多少由教練決定（重量區間照原本的「套用建議區間」操作）。
 */
export function ProgressionCurveCard({ studentId, week }: { studentId: string; week: string }) {
  const { data } = useRemote(() => api<CurveReport>(`/api/coach/curve?studentId=${studentId}&week=${week}`), `curve|${studentId}|${week}`);
  if (!data || (!data.lifts.length && !data.recovery.length)) return null;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">推進曲線</h2>
        <span className="text-xs text-muted">評估 {md(data.weekStart)} 那一週・只當參考</span>
      </div>
      {data.recovery.length > 0 && (
        <div className="mt-2 text-sm">
          <p className="text-xs text-muted">恢復（與前 3 週比）</p>
          {data.recovery.map((r) => <p key={r.text} className={r.tone === "warn" ? "text-brand" : "text-emerald-700"}>{r.tone === "warn" ? "⚠ " : "✓ "}{r.text}</p>)}
        </div>
      )}
      <div className="mt-2 space-y-3">{data.lifts.map((c) => <LiftBlock key={c.lift} curve={c} />)}</div>
    </Card>
  );
}

function LiftBlock({ curve }: { curve: LiftCurve }) {
  const [open, setOpen] = useState(false);
  const s = curve.suggestion;
  return (
    <div className="rounded-xl border border-line p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <b>{LIFT_LABEL[curve.lift]}</b>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[curve.status]}`}>{CURVE_STATUS_LABEL[curve.status]}</span>
      </div>
      {s && (
        <p className="mt-1.5 font-semibold">
          下週頂組建議：{s.loadKg} kg × {s.reps}{s.targetRpe != null ? ` @${s.targetRpe}` : ""}（{signed(s.ratePct)}%）
          <span className="block text-xs font-normal text-muted">{s.basis}</span>
        </p>
      )}
      {s && curve.mode.kind !== "unknown" && (
        <div className="mt-1.5 rounded-lg bg-sub p-2 text-xs">
          <p><b>推進模式：{MODE_LABEL[curve.mode.kind]}</b>{curve.mode.sets ? `（${setsText(curve.mode)}）` : ""}</p>
          {curve.mode.reasons.map((r) => <p key={r} className="text-muted">· {r}</p>)}
        </div>
      )}
      <ul className="mt-1.5 space-y-0.5 text-xs text-muted">{curve.reasons.map((r) => <li key={r}>· {r}</li>)}</ul>
      <p className="mt-1 text-[11px] text-muted">他自己的尺度：{profileText(curve.profile).join("・")}</p>
      {curve.responses.length > 0 && (
        <div className="mt-1.5">
          <p className="text-xs text-muted">推進後的反應</p>
          {curve.responses.map((r) => (
            <p key={r.text} className={`text-xs ${r.tone === "warn" ? "text-brand" : r.tone === "good" ? "text-emerald-700" : ""}`}>{r.tone === "warn" ? "⚠ " : r.tone === "good" ? "✓ " : "· "}{r.text}</p>
          ))}
        </div>
      )}
      <button type="button" className="mt-1.5 text-xs text-brand" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "收起每週紀錄" : `每週紀錄（${curve.weeks.length} 週）`}
      </button>
      {open && (
        <table className="mt-1 w-full text-xs tabular-nums">
          <thead className="text-muted"><tr className="text-left"><th className="font-normal">週</th><th className="font-normal">最大強度</th><th className="font-normal">平均</th><th className="font-normal">相對強度</th><th className="font-normal">組數</th></tr></thead>
          <tbody>
            {curve.weeks.map((w) => (
              <tr key={w.weekStart}>
                <td>{md(w.weekStart)}</td>
                <td>{w.maxKg}×{w.topReps}{w.topRpe != null ? ` @${w.topRpe}` : ""}{w.topTargetRpe != null && <span className="text-muted">（目標 {w.topTargetRpe}）</span>}</td>
                <td>{w.avgKg}</td>
                <td>{w.relIntensity != null ? `${w.relIntensity}%` : "—"}</td>
                <td>{w.workingSets}{w.prescribedSets ? `／${w.prescribedSets}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
