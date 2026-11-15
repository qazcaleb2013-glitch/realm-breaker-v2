"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { FindingLevel, StudentEvaluation } from "@/lib/coach/evaluation";

const LEVEL_STYLE: Record<FindingLevel, { label: string; className: string }> = {
  alert: { label: "警示", className: "bg-destructive/10 text-destructive" },
  watch: { label: "注意", className: "bg-brand/10 text-brand" },
  good: { label: "良好", className: "bg-success/10 text-success" },
};

function shortDate(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${month}/${day}`;
}

/** 教練端：完整數據評估（發現、8 週出席與強度、三項成績、恢復）。 */
export function StudentEvaluationPanel({ studentId }: { studentId: string }) {
  const [data, setData] = useState<StudentEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<StudentEvaluation>(`/api/coach/evaluation?studentId=${encodeURIComponent(studentId)}`)
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "讀取失敗");
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  if (error) return <p className="text-sm text-destructive" role="alert">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">正在整理數據評估…</p>;

  const maxTonnage = Math.max(1, ...data.weeks.map((week) => week.tonnageKg));
  const { recovery } = data;
  return (
    <section aria-label="數據評估" className="glass-card grid gap-4 px-4 py-4">
      <h2 className="text-[15px] font-semibold">數據評估</h2>

      <ul className="grid gap-2">
        {data.findings.map((finding) => (
          <li key={finding.title} className="grid gap-0.5">
            <p className="text-[15px] font-medium">
              <span className={`mr-2 rounded px-1.5 py-0.5 text-[12px] ${LEVEL_STYLE[finding.level].className}`}>{LEVEL_STYLE[finding.level].label}</span>
              {finding.title}
            </p>
            <p className="text-[13px] leading-5 text-muted-foreground">{finding.detail}</p>
          </li>
        ))}
      </ul>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-[13px]">
          <caption className="pb-1 text-left text-[12px] text-muted-foreground">近 8 週（只算已到期的課）</caption>
          <thead className="text-[12px] text-muted-foreground">
            <tr>
              <th className="py-1 pr-2 font-normal">週</th>
              <th className="px-2 font-normal">完成堂</th>
              <th className="px-2 font-normal">完成組</th>
              <th className="px-2 font-normal">RPE 偏差</th>
              <th className="pl-2 font-normal">噸位</th>
            </tr>
          </thead>
          <tbody>
            {data.weeks.map((week) => (
              <tr key={week.weekStart} className="border-t border-border">
                <td className="py-1.5 pr-2">{shortDate(week.weekStart)}</td>
                <td className="px-2">{week.planned ? `${week.done}/${week.planned}` : "—"}</td>
                <td className="px-2">{week.setsPlanned ? `${week.setsDone}/${week.setsPlanned}` : "—"}</td>
                <td className={`px-2 ${week.rpeBias != null && week.rpeBias >= 0.5 ? "text-destructive" : ""}`}>
                  {week.rpeBias == null ? "—" : `${week.rpeBias > 0 ? "+" : ""}${week.rpeBias}`}
                </td>
                <td className="pl-2">
                  {week.tonnageKg > 0 ? (
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="h-1.5 rounded bg-brand" style={{ width: `${Math.max(4, (week.tonnageKg / maxTonnage) * 80)}px` }} />
                      {week.tonnageKg}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {data.lifts.map((lift) => (
          <div key={lift.lift} className="rounded-xl bg-black/5 px-3 py-2">
            <p className="text-[12px] text-muted-foreground">{lift.label}</p>
            <p className="text-[18px] font-semibold">{lift.e1rmKg != null ? `${lift.e1rmKg} kg` : "—"}</p>
            <p className="text-[12px] text-muted-foreground">
              e1RM{lift.deltaKg != null ? ` · 8 週 ${lift.deltaKg > 0 ? "+" : ""}${lift.deltaKg}` : ""}
            </p>
            {lift.topSet ? (
              <p className="text-[12px] text-muted-foreground">
                最重 {lift.topSet.loadKg}×{lift.topSet.reps}（{shortDate(lift.topSet.date)}）
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <p className="text-[13px] leading-6 text-muted-foreground">
        恢復（近 7 天）：HRV {recovery.hrv7 != null ? `${Math.round(recovery.hrv7)} ms` : "—"}
        {recovery.hrvBase != null ? `（28 天基準 ${Math.round(recovery.hrvBase)}）` : ""} · 睡眠{" "}
        {recovery.sleep7 != null ? `${Math.round(recovery.sleep7 * 10) / 10} h` : "—"} · 體重 28 天{" "}
        {recovery.weightChangePct != null ? `${recovery.weightChangePct > 0 ? "+" : ""}${recovery.weightChangePct}%` : "—"}
      </p>
    </section>
  );
}
