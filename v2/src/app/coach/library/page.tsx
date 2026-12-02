"use client";

import { useEffect, useState } from "react";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import { api } from "@/lib/client";
import { LIFT_LABEL, type Lift } from "@/lib/analytics";
import type { ExerciseDef } from "@/lib/exercise-library";

export default function LibraryPage() {
  const [lib, setLib] = useState<ExerciseDef[] | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { api<{ library: ExerciseDef[] }>("/api/coach/library").then((r) => setLib(r.library)).catch((e) => setErr(String(e.message ?? e))); }, []);
  if (!lib) return <Card className="text-sm text-muted">{err || "讀取中…"}</Card>;

  const upd = (i: number, p: Partial<ExerciseDef>) => setLib(lib.map((x, j) => (j === i ? { ...x, ...p, guess: false } : x)));
  const save = async () => {
    setErr(""); setMsg("");
    try { const r = await api<{ library: ExerciseDef[] }>("/api/coach/library", { method: "PUT", body: { library: lib } }); setLib(r.library); setMsg("已儲存"); }
    catch (e) { setErr(String((e as Error).message ?? e)); }
  };
  const reset = async () => {
    if (!confirm("還原成預設動作庫？你改過的比例會消失。")) return;
    const r = await api<{ library: ExerciseDef[] }>("/api/coach/library", { method: "PUT", body: { reset: true } }); setLib(r.library); setMsg("已還原預設");
  };

  return (
    <div className="space-y-4">
      <Card>
        <h1 className="text-lg font-bold">動作庫與換算</h1>
        <p className="mt-1 text-sm text-muted">
          變化式的重量 ÷ 比例 = 折算的比賽動作重量，用來看大項（蹲／推／拉）穩態有沒有進步。例：安全槓 0.85，做 85 kg 約等於低槓蹲 100 kg。
          「追蹤」關掉的動作（例如節奏臥推）不進走勢。標「待確認」的比例是預設猜測，請依學員實際調整。
        </p>
      </Card>
      {(["squat", "bench", "deadlift"] as Lift[]).map((lift) => (
        <Card key={lift}>
          <h2 className="font-bold">{LIFT_LABEL[lift]}</h2>
          <div className="mt-2 space-y-2">
            {lib.map((e, i) => e.lift !== lift ? null : (
              <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-bg p-2">
                <input className={`${inputCls} min-w-0 flex-1`} value={e.name} onChange={(ev) => upd(i, { name: ev.target.value })} />
                <select className={inputCls + " w-auto"} value={e.kind} onChange={(ev) => upd(i, { kind: ev.target.value as ExerciseDef["kind"], ratio: ev.target.value === "competition" ? 1 : e.ratio })}>
                  <option value="competition">比賽動作</option><option value="variant">變化式</option>
                </select>
                {e.kind === "variant" && (
                  <label className="flex items-center gap-1 text-xs text-muted">比例
                    <input className={inputCls + " w-20"} type="number" step="0.01" min="0.3" max="1.5" value={e.ratio} onChange={(ev) => upd(i, { ratio: Number(ev.target.value) })} />
                  </label>
                )}
                <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={e.track} onChange={(ev) => upd(i, { track: ev.target.checked })} />追蹤</label>
                {e.guess && <span className="text-xs text-brand">待確認</span>}
                <button className="text-xs text-muted hover:text-brand" onClick={() => setLib(lib.filter((_, j) => j !== i))}>刪除</button>
              </div>
            ))}
            <button className="text-sm text-brand" onClick={() => setLib([...lib, { id: `lib-${Date.now()}`, name: "新動作", lift, kind: "variant", ratio: 0.9, track: true, guess: false }])}>＋ 新增{LIFT_LABEL[lift]}動作</button>
          </div>
        </Card>
      ))}
      <ErrorList message={err} />
      {msg && <p className="text-sm text-green-700">{msg}</p>}
      <div className="flex gap-3"><Btn onClick={save}>儲存</Btn><button className="text-sm text-muted" onClick={reset}>還原預設</button></div>
    </div>
  );
}
