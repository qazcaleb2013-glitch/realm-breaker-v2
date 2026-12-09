"use client";

import { useEffect, useState } from "react";
import { Btn, Card, ErrorList, inputCls, Skeleton } from "@/components/shell";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { api } from "@/lib/client";
import { LIFT_LABEL, type Lift } from "@/lib/analytics";
import type { ExerciseDef } from "@/lib/exercise-library";

type Row = ExerciseDef & { overridden?: boolean };

export default function LibraryPage() {
  const { students } = useStudents();
  const [studentId, setStudentId] = useState(""); // "" = 全體預設
  const [lib, setLib] = useState<Row[] | null>(null);
  const [base, setBase] = useState<ExerciseDef[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    api<{ library: Row[]; base?: ExerciseDef[] }>(`/api/coach/library${studentId ? `?studentId=${studentId}` : ""}`)
      .then((r) => { if (live) { setLib(r.library); setBase(r.base ?? []); } })
      .catch((e) => { if (live) setErr(String(e.message ?? e)); });
    return () => { live = false; };
  }, [studentId]);
  if (!lib) return (err ? <Card className="text-sm text-muted">{err}</Card> : <Skeleton rows={1} />);
  const perStudent = studentId !== "";
  const baseRatio = (id: string) => base.find((b) => b.id === id)?.ratio;

  const upd = (i: number, p: Partial<ExerciseDef>) => setLib(lib.map((x, j) => (j === i ? { ...x, ...p, guess: false } : x)));
  const save = async () => {
    setErr(""); setMsg("");
    try {
      if (perStudent) {
        const overrides = Object.fromEntries(lib.filter((e) => e.kind === "variant").map((e) => [e.id, e.ratio]));
        await api("/api/coach/library", { method: "PUT", body: { studentId, overrides } });
        const r = await api<{ library: Row[]; base: ExerciseDef[] }>(`/api/coach/library?studentId=${studentId}`); setLib(r.library); setBase(r.base);
      } else {
        const r = await api<{ library: ExerciseDef[] }>("/api/coach/library", { method: "PUT", body: { library: lib } }); setLib(r.library);
      }
      setMsg("已儲存");
    }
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
        <div className="mt-2"><StudentPicker students={[{ id: "", name: "全體預設" } as never, ...(students ?? [])]} value={studentId} onChange={(id) => { setLib(null); setMsg(""); setErr(""); setStudentId(id); }} /></div>
        {perStudent && <p className="mt-2 text-sm text-brand">正在設定這位學員自己的比例；沒改的動作沿用全體預設。只有你看得到、改得了。</p>}
        <p className="mt-1 text-sm text-muted">
          變化式的重量 ÷ 比例 = 折算的比賽動作重量，用來看大項（蹲／推／拉）穩態有沒有進步。例：SSB深蹲 0.90，做 90 kg 約等於低槓深蹲 100 kg。
          「追蹤」關掉的動作（節奏臥推、RDL、直腿硬舉）仍會記錄，但不進走勢。「有研究」= 有對照研究的平均值（高槓深蹲、SSB深蹲）；「經驗值」= 教練實務常用數字，沒有可靠研究，請依學員實際調整。個體差異（槓位、肢長、技術）很大，比例只用來看趨勢，不是精確換算。
        </p>
      </Card>
      {(["squat", "bench", "deadlift"] as Lift[]).map((lift) => (
        <Card key={lift}>
          <h2 className="font-bold">{LIFT_LABEL[lift]}</h2>
          <div className="mt-2 space-y-2">
            {lib.map((e, i) => e.lift !== lift ? null : (
              <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-bg p-2">
                {perStudent
                  ? <span className="min-w-0 flex-1 text-sm">{e.name}{e.kind === "competition" && <span className="text-xs text-muted">（比賽動作）</span>}</span>
                  : <input className={`${inputCls} min-w-0 flex-1`} value={e.name} onChange={(ev) => upd(i, { name: ev.target.value })} />}
                {!perStudent && <select className={inputCls + " w-auto"} value={e.kind} onChange={(ev) => upd(i, { kind: ev.target.value as ExerciseDef["kind"], ratio: ev.target.value === "competition" ? 1 : e.ratio })}>
                  <option value="competition">比賽動作</option><option value="variant">變化式</option>
                </select>}
                {e.kind === "variant" && (
                  <label className="flex items-center gap-1 text-xs text-muted">比例
                    <input className={inputCls + " w-20"} type="number" step="0.01" min="0.3" max="1.5" value={e.ratio} onChange={(ev) => upd(i, { ratio: Number(ev.target.value) })} />
                  </label>
                )}
                {perStudent && e.kind === "variant" && (
                  e.ratio !== baseRatio(e.id)
                    ? <button className="text-xs text-brand" onClick={() => upd(i, { ratio: baseRatio(e.id) ?? e.ratio })}>全體 {baseRatio(e.id)}・還原</button>
                    : <span className="text-xs text-muted">沿用全體</span>
                )}
                {!perStudent && <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={e.track} onChange={(ev) => upd(i, { track: ev.target.checked })} />追蹤</label>}
                {e.kind === "variant" && (e.basis === "study" ? <span className="text-xs text-green-700">有研究</span> : e.basis === "rule" ? <span className="text-xs text-muted">經驗值</span> : e.guess ? <span className="text-xs text-brand">待確認</span> : null)}
                {!perStudent && <button className="text-xs text-muted hover:text-brand" onClick={() => setLib(lib.filter((_, j) => j !== i))}>刪除</button>}
              </div>
            ))}
            {!perStudent && <button className="text-sm text-brand" onClick={() => setLib([...lib, { id: `lib-${Date.now()}`, name: "新動作", lift, kind: "variant", ratio: 0.9, track: true, guess: false }])}>＋ 新增{LIFT_LABEL[lift]}動作</button>}
          </div>
        </Card>
      ))}
      <ErrorList message={err} />
      {msg && <p className="text-sm text-green-700">{msg}</p>}
      <div className="flex gap-3"><Btn onClick={save}>儲存</Btn>{!perStudent && <button className="text-sm text-muted" onClick={reset}>還原預設</button>}</div>
    </div>
  );
}
