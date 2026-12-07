"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, inputCls } from "@/components/shell";
import { api, ApiError } from "@/lib/client";

/** 學員：修改自己的登入密碼。 */
export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setError(""); setMsg("");
    try {
      await api("/api/student/password", { body: { current, next } });
      setMsg("密碼已更新，下次登入請用新密碼。"); setCurrent(""); setNext("");
    } catch (e) { setError(e instanceof ApiError ? e.message : "更新失敗"); }
    setBusy(false);
  }
  if (!open) return <button className="text-sm text-muted underline-offset-2 hover:underline" onClick={() => setOpen(true)}>修改密碼</button>;
  return (
    <Card>
      <h2 className="font-bold">修改密碼</h2>
      <p className="mt-1 text-xs text-muted">改完之後，教練可以在他那邊看到你的新密碼。</p>
      <label className="mt-2 block text-xs text-muted">目前的密碼
        <input className={`${inputCls} mt-1`} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <label className="mt-2 block text-xs text-muted">新密碼（至少 6 個字元）
        <input className={`${inputCls} mt-1`} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <Btn onClick={save} disabled={busy || !current || next.length < 6}>{busy ? "更新中…" : "更新密碼"}</Btn>
        <button className="text-sm text-muted" onClick={() => setOpen(false)}>收起</button>
        <span className="text-sm text-muted">{msg}</span>
      </div>
      <ErrorList message={error} />
    </Card>
  );
}

/** 教練：查看學員的登入密碼（按了才顯示）。 */
export function StudentPassword({ studentId }: { studentId: string }) {
  const [pw, setPw] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");
  async function reveal() {
    setError("");
    try { setPw((await api<{ password: string | null }>(`/api/coach/students/password?studentId=${studentId}`)).password); }
    catch (e) { setError(e instanceof ApiError ? e.message : "讀取失敗"); }
  }
  return (
    <div className="-mt-3 text-xs text-muted">
      {pw === undefined ? <button className="underline-offset-2 hover:text-brand hover:underline" onClick={reveal}>顯示登入密碼</button>
        : pw === null ? <span>登入密碼：尚未記錄（學員修改密碼後會出現在這裡）</span>
        : <span>登入密碼：<b className="select-all text-ink">{pw}</b>　<button className="underline-offset-2 hover:underline" onClick={() => setPw(undefined)}>隱藏</button></span>}
      {error && <span className="ml-2 text-brand">{error}</span>}
    </div>
  );
}
