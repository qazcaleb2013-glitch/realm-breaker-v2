"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, Skeleton } from "@/components/shell";
import { StudentPicker, useStudents } from "@/components/student-picker";
import { api, ApiError, useRemote } from "@/lib/client";

interface Rev { id: string; modifiedTime: string }
interface Missing { days: { id: string; date: string; week: string; title: string; items: number; sets: number }[]; cycles: { id: string; name: string; startWeek: string; weeks: number }[] }

const taipei = (iso: string) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** 找回被蓋掉的課表：選學員 → 選一個「當時還在」的歷史版本 → 勾選要補回的天。只補現在沒有的，不覆蓋現有資料。 */
export default function RecoverPage() {
  const { students } = useStudents();
  const [picked, setPicked] = useState("");
  const studentId = picked || students?.[0]?.id || "";
  const [rev, setRev] = useState("");
  const [missing, setMissing] = useState<Missing | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selCycles, setSelCycles] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const { data, error } = useRemote(() => (studentId ? api<{ revisions: Rev[] }>(`/api/coach/recover?studentId=${studentId}`) : Promise.resolve({ revisions: [] })), `rev|${studentId}`);
  if (!students) return <Skeleton />;

  async function look(id: string) {
    setRev(id); setMissing(null); setMsg(""); setBusy(true);
    try {
      const m = await api<Missing>(`/api/coach/recover?studentId=${studentId}&revision=${encodeURIComponent(id)}`, { timeoutMs: 60000 });
      setMissing(m); setSel(new Set(m.days.map((d) => d.id))); setSelCycles(new Set(m.cycles.map((c) => c.id)));
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "讀取失敗，請再試一次"); }
    setBusy(false);
  }
  async function restore() {
    if (!confirm(`補回 ${sel.size} 天、${selCycles.size} 個週期？不會覆蓋現有資料。`)) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ days: number; items: number; sets: number; cycles: number }>("/api/coach/recover", { body: { studentId, revision: rev, dayIds: [...sel], cycleIds: [...selCycles] }, timeoutMs: 60000 });
      setMsg(`已補回 ${r.days} 天、${r.items} 個動作、${r.sets} 組紀錄、${r.cycles} 個週期。回排課頁重新整理看看。`);
      setMissing(null);
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "補回失敗"); }
    setBusy(false);
  }
  const toggle = (set: Set<string>, id: string, fn: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); fn(n); };

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">找回課表</h1>
        <Link href="/coach/plan" className="text-sm text-muted">← 排課</Link>
      </div>
      <StudentPicker students={students} value={studentId} onChange={(id) => { setPicked(id); setRev(""); setMissing(null); setMsg(""); }} />
      <Card>
        <p className="text-sm text-muted">選一個「課表還在」的時間點。這會列出那時有、現在沒有的課表日；只補回現在沒有的，不會覆蓋現有資料。</p>
        {error && <p className="mt-2 text-sm text-brand">{error}</p>}
        {!data ? <Skeleton /> : (
          <div className="mt-2 flex flex-wrap gap-2">
            {data.revisions.map((r) => (
              <button key={r.id} type="button" disabled={busy} onClick={() => void look(r.id)}
                className={`rounded-full border px-3 py-1 text-sm ${rev === r.id ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line text-muted"}`}>{taipei(r.modifiedTime)}</button>
            ))}
          </div>
        )}
      </Card>
      {busy && <p className="text-sm text-muted">處理中…（版本檔案很大，要等幾秒）</p>}
      {missing && (
        <Card>
          {missing.days.length === 0 && missing.cycles.length === 0 ? <p className="text-sm text-muted">這個版本裡沒有現在缺少的課表。試試更早或更晚的版本。</p> : (
            <>
              <p className="text-sm font-semibold">這個版本有、現在沒有的：</p>
              {missing.cycles.map((c) => (
                <label key={c.id} className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={selCycles.has(c.id)} onChange={() => toggle(selCycles, c.id, setSelCycles)} />週期「{c.name}」{c.weeks} 週（{c.startWeek} 起）</label>
              ))}
              {missing.days.map((d) => (
                <label key={d.id} className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={sel.has(d.id)} onChange={() => toggle(sel, d.id, setSel)} />{d.week} 那週・{d.date.slice(5)}{d.title ? `・${d.title}` : ""}（{d.items} 個動作{d.sets ? `、${d.sets} 組紀錄` : ""}）</label>
              ))}
              <Btn className="mt-3 w-full" disabled={busy || (sel.size === 0 && selCycles.size === 0)} onClick={restore}>補回勾選的項目</Btn>
            </>
          )}
        </Card>
      )}
      {msg && <p className="rounded-lg bg-bg p-3 text-sm">{msg}</p>}
      {studentId && <MoveWeeks key={studentId} studentId={studentId} />}
    </div>
  );
}

interface CycleRow { id: string; name: string; startWeek: string; end: string; weeks: number; days: number; weeksWithDays: string[] }

/** 課表被排到很後面的週期時，把那幾週搬回來；搬完後可刪掉沒有課表的空週期。 */
function MoveWeeks({ studentId }: { studentId: string }) {
  const { data, error, reload } = useRemote(() => api<{ cycles: CycleRow[] }>(`/api/coach/recover/move?studentId=${studentId}`), `move|${studentId}`);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function move() {
    if (!confirm(`把 ${from} 起的 ${weeks} 週課表搬到 ${to} 那週？目標週原本沒練過的課會被換掉。`)) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ moved: number; replaced: number }>("/api/coach/recover/move", { body: { studentId, action: "move", from, to, weeks }, timeoutMs: 60000 });
      setMsg(`已搬 ${r.moved} 天${r.replaced ? `，換掉原本的 ${r.replaced} 天` : ""}。`); reload();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "搬移失敗"); }
    setBusy(false);
  }
  async function removeEmpty(ids: string[]) {
    if (!confirm(`刪掉 ${ids.length} 個沒有課表的週期？`)) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ removed: string[]; kept: string[] }>("/api/coach/recover/move", { body: { studentId, action: "removeEmpty", cycleIds: ids }, timeoutMs: 60000 });
      setMsg(`已刪 ${r.removed.length} 個空週期${r.kept.length ? `；${r.kept.join("、")} 還有課表，沒刪` : ""}。`); reload();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "刪除失敗"); }
    setBusy(false);
  }
  const [shiftId, setShiftId] = useState("");
  const [shiftWeeks, setShiftWeeks] = useState(1);
  async function shift() {
    const c = data?.cycles.find((x) => x.id === shiftId);
    if (!c) return;
    if (!confirm(`把週期「${c.name}」整個${shiftWeeks > 0 ? "往後" : "往前"}挪 ${Math.abs(shiftWeeks)} 週？裡面每一天（含已練的紀錄）都跟著挪，週次不變。`)) return;
    setBusy(true); setMsg("");
    try {
      const r = await api<{ moved: number; from: string; to: string }>("/api/coach/recover/move", { body: { studentId, action: "shiftCycle", cycleId: c.id, weeks: shiftWeeks }, timeoutMs: 60000 });
      setMsg(`已把「${c.name}」從 ${r.from} 起改成 ${r.to} 起，挪了 ${r.moved} 天。`); reload();
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "挪動失敗"); }
    setBusy(false);
  }
  const empty = data?.cycles.filter((c) => c.days === 0) ?? [];

  return (
    <Card>
      <p className="text-sm font-semibold">課表排到後面的週期了？搬回來</p>
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
      {!data ? <Skeleton /> : (
        <>
          <ul className="mt-2 space-y-1 text-sm">
            {data.cycles.map((c) => (
              <li key={c.id}>「{c.name}」{c.startWeek} 起 {c.weeks} 週：{c.days ? `${c.days} 天課（${c.weeksWithDays.join("、")} 那週）` : "沒有課表"}</li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <label>從這週（週一）<input type="date" className="w-full rounded border border-line p-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>搬到這週（週一）<input type="date" className="w-full rounded border border-line p-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            <label>週數<input type="number" min={1} max={52} className="w-full rounded border border-line p-1" value={weeks} onChange={(e) => setWeeks(Number(e.target.value) || 1)} /></label>
          </div>
          <Btn className="mt-2 w-full" disabled={busy || !from || !to} onClick={move}>搬過去</Btn>
          <p className="mt-4 text-sm font-semibold">學員整個週期晚一週才練？整個週期一起挪</p>
          <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
            <label className="col-span-2">週期<select className="w-full rounded border border-line p-1" value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">選週期</option>
              {data.cycles.map((c) => <option key={c.id} value={c.id}>{c.name}（{c.startWeek} 起）</option>)}
            </select></label>
            <label>挪幾週（往前用負數）<input type="number" min={-52} max={52} className="w-full rounded border border-line p-1" value={shiftWeeks} onChange={(e) => setShiftWeeks(Number(e.target.value) || 1)} /></label>
          </div>
          <Btn className="mt-2 w-full" disabled={busy || !shiftId || shiftWeeks === 0} onClick={shift}>整個週期挪過去</Btn>
          {empty.length > 0 && <Btn className="mt-2 w-full" disabled={busy} onClick={() => removeEmpty(empty.map((c) => c.id))}>刪掉 {empty.length} 個沒有課表的週期</Btn>}
        </>
      )}
      {msg && <p className="mt-2 rounded-lg bg-bg p-3 text-sm">{msg}</p>}
    </Card>
  );
}
