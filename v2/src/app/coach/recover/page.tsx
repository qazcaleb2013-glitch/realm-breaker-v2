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
    </div>
  );
}
