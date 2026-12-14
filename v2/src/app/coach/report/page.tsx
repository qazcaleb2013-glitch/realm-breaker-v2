"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { addDays } from "@/lib/dates";
import type { WeeklyReport } from "@/lib/weekly-report";

const md = (d: string) => d.slice(5).replace("-", "/");

/** 把本週統整存到雲端硬碟（每週六晚上也會自動存一次，給每週六的自動整理讀）。 */
function SaveDigest() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const save = async () => {
    setState("busy");
    try {
      await api("/api/coach/weekly-digest", { method: "POST", timeoutMs: 60_000 });
      setState("done");
    } catch {
      setState("fail");
    }
  };
  return (
    <Card className="flex items-center justify-between gap-3 text-sm">
      <p className="text-muted">
        {state === "done" ? "✓ 本週統整已存到雲端硬碟" : state === "fail" ? "存檔失敗，請再試一次" : "本週統整每週六晚上 8 點自動存到雲端硬碟"}
      </p>
      <Btn variant="ghost" onClick={save} disabled={state === "busy"}>{state === "busy" ? "存檔中…" : "現在存一份"}</Btn>
    </Card>
  );
}

export default function ReportPage() {
  const [week, setWeek] = useState<string | null>(null);
  const { data } = useRemote(() => api<WeeklyReport>(`/api/coach/weekly-report${week ? `?week=${week}` : ""}`), `report|${week ?? "last"}`);
  if (!data) return <Skeleton />;
  const planned = data.rows.filter((r) => r.days.total > 0);
  const full = planned.filter((r) => r.days.done >= r.days.total);
  const behind = planned.filter((r) => r.days.done < r.days.total);
  const prs = data.rows.filter((r) => r.prs.length);
  const high = data.rows.filter((r) => r.rpeOver !== null && r.rpeOver >= 1);
  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between">
        <Btn variant="ghost" onClick={() => setWeek(addDays(data.week, -7))}>‹</Btn>
        <div className="text-center"><h1 className="text-xl font-bold">每週報告</h1><p className="text-sm text-muted">{md(data.week)}–{md(data.end)}</p></div>
        <Btn variant="ghost" onClick={() => setWeek(addDays(data.week, 7))}>›</Btn>
      </div>
      <SaveDigest />
      <Card className="space-y-2 text-sm">
        <p>✅ 完成全部：{full.length ? full.map((r) => r.name).join("、") : "－"}</p>
        <p>⚠️ 沒練完：{behind.length ? behind.map((r) => `${r.name}（${r.days.done}/${r.days.total} 天）`).join("、") : "－"}</p>
        <p>🏆 新紀錄：{prs.length ? prs.map((r) => `${r.name} ${r.prs.join("、")}`).join("；") : "－"}</p>
        <p>📈 RPE 偏高：{high.length ? high.map((r) => `${r.name} +${r.rpeOver}`).join("、") : "－"}</p>
      </Card>
      {data.rows.map((r) => (
        <Card key={r.id}>
          <div className="flex items-baseline justify-between"><h2 className="font-bold">{r.name}</h2><Link className="text-xs text-brand" href={`/coach?studentId=${r.id}`}>看數據</Link></div>
          <dl className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
            <div><dt className="text-muted">天數</dt><dd className="font-bold">{r.days.total ? `${r.days.done}/${r.days.total}` : "－"}</dd></div>
            <div><dt className="text-muted">組數</dt><dd className="font-bold">{r.sets.planned ? `${r.sets.done}/${r.sets.planned}` : "－"}</dd></div>
            <div><dt className="text-muted">RPE 差</dt><dd className={`font-bold ${r.rpeOver !== null && r.rpeOver >= 1 ? "text-brand" : ""}`}>{r.rpeOver === null ? "－" : `${r.rpeOver > 0 ? "+" : ""}${r.rpeOver}`}</dd></div>
            <div><dt className="text-muted">填狀態</dt><dd className="font-bold">{r.readinessDays} 天</dd></div>
          </dl>
          {r.prs.length > 0 && <p className="mt-2 text-xs text-brand">🏆 {r.prs.join("、")}</p>}
        </Card>
      ))}
    </div>
  );
}
