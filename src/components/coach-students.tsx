"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import type { CoachNote, StudentSheetLink } from "@/lib/domain";
import { formatTaipeiDateTime } from "@/lib/labels";

type Row = {
  id: string;
  name: string;
  email: string | null;
  sheet: StudentSheetLink | null;
  coachNote: CoachNote | null;
  today: string | null;
};
type ListResponse = { students: Row[]; sheetsConfigured: boolean };

/** 教練首頁上的「學生與試算表」：建立學生帳號、連結試算表、立即同步。 */
export function CoachStudents() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    setData(await api<ListResponse>("/api/coach/students"));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the student list after paint
    load().catch((caught) => setError(caught instanceof Error ? caught.message : "讀取失敗"));
  }, [load]);

  async function sync(studentId: string) {
    setBusy(studentId);
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ todayKey: string | null; history: number }>("/api/coach/sheet-sync", {
        method: "POST",
        body: JSON.stringify({ studentId }),
      });
      setMessage(
        result.todayKey
          ? `已同步：今天的課是 ${result.todayKey.replace("w", "Week ").replace("d", " Day ")}，匯入 ${result.history} 堂歷史`
          : `已同步：課表已全部完成，匯入 ${result.history} 堂歷史`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "同步失敗");
      await load().catch(() => undefined);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="glass-card grid gap-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">學生與試算表</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            課表從試算表讀進來；學生在網站記錄後，實際重量、末組重量、末組 RPE 會自動寫回試算表。
          </p>
        </div>
        <Button type="button" className="h-11" onClick={() => setFormOpen((open) => !open)}>
          {formOpen ? "收起" : "新增學生"}
        </Button>
      </div>

      {data && !data.sheetsConfigured ? (
        <p className="rounded-xl bg-brand/10 px-3 py-2.5 text-sm ring-1 ring-brand/40">
          還沒設定 Google 服務帳戶，目前無法讀寫試算表。請在 Vercel 加上 GOOGLE_SERVICE_ACCOUNT_EMAIL 和
          GOOGLE_SERVICE_ACCOUNT_KEY。
        </p>
      ) : null}

      {formOpen ? (
        <NewStudentForm
          onCreated={async (text) => {
            setFormOpen(false);
            setMessage(text);
            await load();
          }}
        />
      ) : null}

      {message ? (
        <p className="text-sm" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {data ? (
        <ul className="grid gap-2">
          {data.students.map((student) => (
            <li
              key={student.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-4 py-3 ring-1 ring-white/10"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {student.name}
                  {student.email ? <span className="ml-2 text-xs text-muted-foreground">{student.email}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {student.sheet
                    ? `試算表分頁「${student.sheet.tab}」· ${
                        student.sheet.lastSyncedAt
                          ? `上次同步 ${formatTaipeiDateTime(student.sheet.lastSyncedAt)}`
                          : "尚未同步"
                      }`
                    : "未連結試算表"}
                  {student.today ? ` · 今天：${student.today}` : ""}
                </p>
                {student.sheet?.lastError ? (
                  <p className="text-xs text-destructive">{student.sheet.lastError}</p>
                ) : null}
              </div>
              {student.sheet ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={busy !== null}
                  onClick={() => void sync(student.id)}
                >
                  {busy === student.id ? "同步中…" : "立即同步"}
                </Button>
              ) : null}
              <NoteEditor studentId={student.id} initial={student.coachNote?.text ?? ""} />
            </li>
          ))}
          {data.students.length === 0 ? <li className="text-sm text-muted-foreground">還沒有學生。</li> : null}
        </ul>
      ) : null}
    </section>
  );
}

function NewStudentForm({ onCreated }: { onCreated: (message: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const [tab, setTab] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ todayKey: string | null; syncError: string | null }>("/api/coach/students", {
        method: "POST",
        body: JSON.stringify({ name, email, password, sheetUrl, tab }),
      });
      await onCreated(
        result.syncError
          ? `已建立 ${name} 的帳號，但試算表同步失敗：${result.syncError}`
          : sheetUrl
            ? `已建立 ${name} 的帳號並同步課表。登入：${email}`
            : `已建立 ${name} 的帳號。登入：${email}`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "建立失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="姓名" value={name} onChange={setName} required />
        <Field label="Email（登入帳號）" value={email} onChange={setEmail} type="email" required />
        <Field label="臨時密碼（至少 6 字）" value={password} onChange={setPassword} required />
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label="試算表網址（選填）" value={sheetUrl} onChange={setSheetUrl} placeholder="https://docs.google.com/spreadsheets/d/…" />
        <Field label="分頁名稱" value={tab} onChange={setTab} placeholder="例如：境界滅殺者.改" />
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-11" disabled={busy}>
        {busy ? "建立中…" : "建立帳號並同步課表"}
      </Button>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span>{label}</span>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 md:text-base"
      />
    </label>
  );
}

/** 教練提醒：顯示在學生課表最上方。 */
function NoteEditor({ studentId, initial }: { studentId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/coach/note", { method: "POST", body: JSON.stringify({ studentId, text }) });
      setSaved(text.trim());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  const id = `note-${studentId}`;
  return (
    <div className="grid w-full gap-2">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        給學生的提醒（顯示在他課表最上方，清空＝不顯示）
      </label>
      <textarea
        id={id}
        value={text}
        maxLength={500}
        rows={2}
        onChange={(event) => setText(event.target.value)}
        className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm leading-6 outline-none focus:border-brand/60"
        placeholder="例如：今天容量日，頂組照 RPE 抓重量，不要追。"
      />
      <div className="flex items-center justify-end gap-3">
        {error ? <span className="text-xs text-destructive">{error}</span> : null}
        {text.trim() === saved && saved ? <span className="text-xs text-muted-foreground">已顯示給學生</span> : null}
        <Button type="button" variant="outline" className="h-9" disabled={busy || text.trim() === saved} onClick={() => void save()}>
          {busy ? "儲存中…" : "儲存提醒"}
        </Button>
      </div>
    </div>
  );
}
