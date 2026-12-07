"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { BoardRow } from "@/lib/leaderboard";

const MEDAL = ["🥇", "🥈", "🥉"];
type Row = Pick<BoardRow, "id" | "name" | "score"> & Partial<BoardRow>;

export function Leaderboard({ coach }: { coach?: boolean }) {
  const { data, reload } = useRemote(() => api<{ rows: Row[]; public: boolean; formula: "dots" | "gl" }>("/api/coach/leaderboard"), "leaderboard");
  if (!data) return coach ? <p className="py-10 text-center text-muted">讀取中…</p> : null;
  if (!coach && !data.public) return null;
  const put = async (body: Record<string, unknown>) => { await api("/api/coach/leaderboard", { method: "PUT", body }); reload(); };
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">Realm Breaker 排行</h2>
        <span className="text-xs text-muted">{data.formula === "gl" ? "IPF GL" : "DOTS"}・近 4 週估計 1RM</span>
      </div>
      {coach && (
        <div className="mt-2 flex gap-2 text-sm">
          {(["dots", "gl"] as const).map((f) => (
            <button key={f} type="button" onClick={() => put({ formula: f })} className={`flex-1 rounded-lg border py-1.5 ${data.formula === f ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{f === "gl" ? "IPF GL" : "DOTS"}</button>
          ))}
        </div>
      )}
      {coach && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={data.public} onChange={(e) => put({ public: e.target.checked })} />
          開放給學員看（學員只看到名字和分數）
        </label>
      )}
      <ul className="mt-2 divide-y divide-line text-sm">
        {data.rows.map((r, i) => (
          <li key={r.id} className="py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{r.score !== null && i < 3 ? MEDAL[i] : "　"} {r.name}</span>
              <b>{r.score ?? "－"}</b>
            </div>
            {coach && (
              <div className="mt-1 flex items-center justify-between text-xs text-muted">
                <span>{r.total ? `${r.squat} / ${r.bench} / ${r.deadlift} = ${r.total} kg` : "三項估計不足"}{r.bodyweightKg ? `・體重 ${r.bodyweightKg}` : "・沒有體重紀錄"}</span>
                <select aria-label={`${r.name} 性別`} className={`rounded border px-1 ${r.sexSet ? "border-line" : "border-brand text-brand"}`} value={r.sex} onChange={(e) => put({ studentId: r.id, sex: e.target.value })}>
                  <option value="M">男{r.sexSet ? "" : "（預設）"}</option>
                  <option value="F">女</option>
                </select>
              </div>
            )}
          </li>
        ))}
      </ul>
      {coach && <p className="mt-2 text-[11px] text-muted">需要深蹲、臥推、硬舉都有紀錄，加上體重，才會算分。</p>}
    </Card>
  );
}
