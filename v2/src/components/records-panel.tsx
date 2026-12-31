"use client";

import { useState } from "react";
import { Card, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { RM_REPS, SHOWN_REPS, type ExerciseRecords, type RmReps } from "@/lib/records";
import { inputCls } from "@/components/shell";

const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

/** PR 與 3 / 5 / 8 / 10RM。自動由訓練紀錄統計，學員與教練都可以手動修正或補登。 */
export function RecordsPanel({ studentId, startAdding = false }: { studentId?: string; startAdding?: boolean }) {
  const q = studentId ? `?studentId=${studentId}` : "";
  const { data, error, reload } = useRemote(() => api<{ records: ExerciseRecords[] }>(`/api/records${q}`), `records|${studentId ?? "me"}`);
  const [picked, setPicked] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ exercise: string; reps: RmReps; kg: string; date: string } | null>(() =>
    startAdding ? { exercise: "", reps: 1, kg: "", date: today() } : null,
  );
  const [adding, setAdding] = useState(startAdding);
  const [showAll, setShowAll] = useState(false);
  const [msg, setMsg] = useState("");
  if (!data) return (error ? <Card className="text-sm text-muted">{error}</Card> : <Skeleton rows={1} />);
  const list = data.records;
  const cur = list.find((r) => r.exercise === picked) ?? list[0];

  async function save() {
    if (!edit) return;
    setMsg("");
    try {
      await api("/api/records", { method: "PUT", body: { studentId, exercise: edit.exercise.trim(), reps: edit.reps, kg: Number(edit.kg), date: edit.date } });
      setEdit(null); setAdding(false); setPicked(edit.exercise.trim()); reload();
    } catch (e) { setMsg(String((e as Error).message ?? e)); }
  }
  async function revert(id: string) {
    await api(`/api/records?id=${id}${studentId ? `&studentId=${studentId}` : ""}`, { method: "DELETE" });
    reload();
  }

  return (
    <Card>
      <h2 className="font-bold">最佳紀錄（PR・RM）</h2>
      <p className="text-xs text-muted">
        自動統計：勾了「測試組」的正式組裡，「次數 ≥ n」最重的一組（做 6 下的重量也算 5RM）。沒勾測試組的訓練組不計入。有誤或想補登舊紀錄，可以直接修改；刪除手動值就回到自動統計。
      </p>
      {list.length === 0 && <p className="mt-3 text-sm text-muted">還沒有紀錄。記錄幾組之後會自動出現，也可以先手動新增。</p>}
      {list.length > 0 && (
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {list.map((r) => (
            <button key={r.exercise} onClick={() => { setPicked(r.exercise); setEdit(null); }}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm ${r.exercise === cur?.exercise ? "btn-primary border-transparent" : "border-line bg-bg text-ink"}`}>{r.exercise}</button>
          ))}
        </div>
      )}
      {cur && (
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th className="py-1">次數</th><th>重量</th><th>日期</th><th></th></tr></thead>
          <tbody>
            {RM_REPS.filter((n) => showAll || SHOWN_REPS.includes(n) || (cur.rms[n]?.source === "manual")).map((n) => {
              const c = cur.rms[n];
              const editing = edit && edit.exercise === cur.exercise && edit.reps === n;
              return (
                <tr key={n} className="border-t border-line align-middle">
                  <td className="py-1.5 font-semibold">{n === 1 ? "PR（1RM）" : `${n}RM`}</td>
                  {editing ? (
                    <>
                      <td><input className={inputCls + " w-20"} inputMode="decimal" value={edit.kg} onChange={(e) => setEdit({ ...edit, kg: e.target.value })} /></td>
                      <td><input className={inputCls + " w-32"} type="date" max={today()} value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></td>
                      <td className="whitespace-nowrap text-right text-xs"><button className="text-brand" onClick={save}>儲存</button>　<button className="text-muted" onClick={() => setEdit(null)}>取消</button></td>
                    </>
                  ) : (
                    <>
                      <td>{c ? <b>{c.kg} kg</b> : <span className="text-muted">－</span>}{c?.source === "manual" && <span className="ml-1 text-[11px] text-brand">手動{c.autoKg ? `（自動 ${c.autoKg}）` : ""}</span>}</td>
                      <td className="text-muted">{c?.date ?? ""}</td>
                      <td className="whitespace-nowrap text-right text-xs">
                        <button className="text-muted hover:text-brand" onClick={() => setEdit({ exercise: cur.exercise, reps: n, kg: c ? String(c.kg) : "", date: c?.date ?? today() })}>{c ? "修改" : "補登"}</button>
                        {c?.recordId && <button className="ml-2 text-muted hover:text-brand" onClick={() => revert(c.recordId!)}>刪除手動值</button>}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {cur && (
        <button className="mt-2 text-xs text-muted hover:text-brand" onClick={() => setShowAll(!showAll)}>{showAll ? "只顯示 1・3・5・8・10RM" : "顯示全部 1～10RM"}</button>
      )}
      {msg && <p role="alert" className="mt-2 text-sm text-brand">{msg}</p>}
      {adding ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-bg p-2 text-sm">
          <input className={inputCls + " min-w-0 flex-1"} placeholder="動作名稱（例：低槓深蹲）" value={edit?.exercise ?? ""} onChange={(e) => setEdit({ exercise: e.target.value, reps: edit?.reps ?? 1, kg: edit?.kg ?? "", date: edit?.date ?? today() })} />
          <select className={inputCls + " w-auto"} value={edit?.reps ?? 1} onChange={(e) => setEdit({ exercise: edit?.exercise ?? "", reps: Number(e.target.value) as RmReps, kg: edit?.kg ?? "", date: edit?.date ?? today() })}>
            {RM_REPS.map((n) => <option key={n} value={n}>{n === 1 ? "PR（1RM）" : `${n}RM`}</option>)}
          </select>
          <input className={inputCls + " w-20"} inputMode="decimal" placeholder="kg" value={edit?.kg ?? ""} onChange={(e) => setEdit({ exercise: edit?.exercise ?? "", reps: edit?.reps ?? 1, kg: e.target.value, date: edit?.date ?? today() })} />
          <input className={inputCls + " w-32"} type="date" max={today()} value={edit?.date ?? today()} onChange={(e) => setEdit({ exercise: edit?.exercise ?? "", reps: edit?.reps ?? 1, kg: edit?.kg ?? "", date: e.target.value })} />
          <button className="text-brand" onClick={save}>新增</button>
          <button className="text-muted" onClick={() => { setAdding(false); setEdit(null); }}>取消</button>
        </div>
      ) : (
        <button className="mt-3 text-sm text-brand" onClick={() => { setAdding(true); setEdit({ exercise: cur?.exercise ?? "", reps: 1, kg: "", date: today() }); }}>＋ 新增／補登紀錄</button>
      )}
    </Card>
  );
}
