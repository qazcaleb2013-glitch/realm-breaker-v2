"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import type { BoardRow } from "@/lib/leaderboard";

const MEDAL = ["🥇", "🥈", "🥉"];
type Row = Pick<BoardRow, "id" | "name" | "score"> & Partial<BoardRow>;

export function Leaderboard({ coach }: { coach?: boolean }) {
  const { data, reload } = useRemote(() => api<{ rows: Row[]; public: boolean; formula: "dots" | "gl"; meId?: string }>("/api/coach/leaderboard"), "leaderboard");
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
          開放給學員看（學員只看到名字和分數，看得到自己的三項）
        </label>
      )}
      {!coach && (() => {
        const me = data.rows.find((r) => r.id === data.meId);
        const ranked = data.rows.filter((r) => r.score !== null);
        const rank = me && me.score !== null ? ranked.findIndex((r) => r.id === me.id) + 1 : 0;
        if (!me) return null;
        return rank > 0 ? (
          <p className="mt-2 rounded-lg bg-brand-soft px-3 py-2 text-sm">
            你現在第 <b>{rank}</b> 名（共 {ranked.length} 人）・{data.formula === "gl" ? "IPF GL" : "DOTS"} <b>{me.score}</b>
            {me.total ? <span className="block text-xs text-muted">蹲 {me.squat} ＋ 推 {me.bench} ＋ 拉 {me.deadlift} ＝ {me.total} kg（估計 1RM）・體重 {me.bodyweightKg} kg</span> : null}
          </p>
        ) : (
          <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs text-muted">
            你還沒排名：需要深蹲、臥推、硬舉都有正式組紀錄{me.bodyweightKg ? "" : "，還要記錄體重（在上方「體重」卡片）"}。
          </p>
        );
      })()}
      <ul className="mt-2 divide-y divide-line text-sm">
        {data.rows.map((r, i) => (
          <li key={r.id} className={`py-2 ${r.id === data.meId ? "-mx-2 rounded-lg bg-brand-soft px-2" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{r.score !== null && i < 3 ? MEDAL[i] : r.score !== null ? <span className="inline-block w-6 text-center text-xs text-muted">{i + 1}</span> : "　"} {r.name}{r.id === data.meId ? <em className="ml-1 text-xs not-italic text-brand">你</em> : null}</span>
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
      {!coach && <p className="mt-2 text-[11px] text-muted">{data.formula === "gl" ? "IPF GL" : "DOTS"} 是用體重校正過的三項總和分數，體重不同也能比。用最近 4 週的估計 1RM 計算，不是比賽成績。</p>}
      {coach && <p className="mt-2 text-[11px] text-muted">需要深蹲、臥推、硬舉都有紀錄，加上體重，才會算分。</p>}
    </Card>
  );
}
