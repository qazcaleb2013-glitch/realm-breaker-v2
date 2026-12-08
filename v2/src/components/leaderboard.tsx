"use client";

import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { useState } from "react";
import type { BoardRow } from "@/lib/leaderboard";
import { BOARDS, type BoardEntry, type BoardKey } from "@/lib/boards";

const MEDAL = ["🥇", "🥈", "🥉"];
type Row = Pick<BoardRow, "id" | "name" | "score"> & Partial<BoardRow>;

export function Leaderboard({ coach }: { coach?: boolean }) {
  const { data, reload } = useRemote(() => api<{ rows: Row[]; boards?: Record<BoardKey, BoardEntry[]>; public: boolean; formula: "dots" | "gl"; meId?: string }>("/api/coach/leaderboard"), "leaderboard");
  const [tab, setTab] = useState<BoardKey>("score");
  if (!data) return coach ? <p className="py-10 text-center text-muted">讀取中…</p> : null;
  if (!coach && !data.public) return null;
  const put = async (body: Record<string, unknown>) => { await api("/api/coach/leaderboard", { method: "PUT", body }); reload(); };
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold">Realm Breaker 排行</h2>
        <span className="text-xs text-muted">{data.formula === "gl" ? "IPF GL" : "DOTS"}・比賽成績</span>
      </div>
      <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 text-xs">
        {BOARDS.map((b) => (
          <button key={b.key} type="button" onClick={() => setTab(b.key)} className={`shrink-0 rounded-full border px-2.5 py-1 ${tab === b.key ? "border-brand bg-brand text-white" : "border-line bg-card"}`}>{b.label}</button>
        ))}
      </div>
      {tab !== "score" && data.boards && <SimpleBoard rows={data.boards[tab]} meId={data.meId} unit={BOARDS.find((b) => b.key === tab)!.unit} note={BOARDS.find((b) => b.key === tab)!.note} signed={tab === "week" || tab === "quarter" || tab === "year"} />}
      {tab === "score" && (<>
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
            {me.total ? <span className="block text-xs text-muted">{me.meet ? `${me.meet.name}（${me.meet.date}）：` : ""}蹲 {me.squat} ＋ 推 {me.bench} ＋ 拉 {me.deadlift} ＝ {me.total} kg・過磅 {me.bodyweightKg} kg</span> : null}
          </p>
        ) : (
          <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs text-muted">
            你還沒排名：排行榜只看比賽成績。比賽結束後，到下面「比賽日期」卡片登錄三項成功的最好一把和過磅體重。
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
                <span>{r.total ? `${r.squat} / ${r.bench} / ${r.deadlift} = ${r.total} kg・過磅 ${r.bodyweightKg}・${r.meet?.name ?? ""}` : "還沒有比賽成績"}</span>
                <select aria-label={`${r.name} 性別`} className={`rounded border px-1 ${r.sexSet ? "border-line" : "border-brand text-brand"}`} value={r.sex} onChange={(e) => put({ studentId: r.id, sex: e.target.value })}>
                  <option value="M">男{r.sexSet ? "" : "（預設）"}</option>
                  <option value="F">女</option>
                </select>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!coach && <p className="mt-2 text-[11px] text-muted">{data.formula === "gl" ? "IPF GL" : "DOTS"} 是用體重校正過的三項總和分數，體重不同也能比。只用比賽成績（三項都成功、有過磅體重），多場比賽取分數最高的一場。</p>}
      {coach && <p className="mt-2 text-[11px] text-muted">只算比賽成績：三項都有成功的一把、有過磅體重，才會排名。成績在「學員」頁的比賽卡片登錄。</p>}
      </>)}
    </Card>
  );
}

function SimpleBoard({ rows, meId, unit, note, signed }: { rows: BoardEntry[]; meId?: string; unit: string; note: string; signed: boolean }) {
  const fmt = (v: number) => `${signed && v > 0 ? "+" : ""}${v}${unit ? ` ${unit}` : ""}`;
  let rank = 0;
  return (
    <>
      <ul className="mt-2 divide-y divide-line text-sm">
        {rows.map((r) => {
          if (r.value !== null) rank++;
          return (
            <li key={r.id} className={`flex items-center justify-between gap-2 py-2 ${r.id === meId ? "-mx-2 rounded-lg bg-brand-soft px-2" : ""}`}>
              <span className="font-medium">{r.value !== null ? (rank <= 3 ? MEDAL[rank - 1] : <span className="inline-block w-6 text-center text-xs text-muted">{rank}</span>) : "　"} {r.name}{r.id === meId ? <em className="ml-1 text-xs not-italic text-brand">你</em> : null}</span>
              <b className={signed && r.value !== null && r.value < 0 ? "text-muted" : ""}>{r.value === null ? "－" : fmt(r.value)}</b>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-muted">{note}。資料不足的人不排名。</p>
    </>
  );
}
