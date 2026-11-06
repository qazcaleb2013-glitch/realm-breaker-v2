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
  active: boolean;
  email: string | null;
  sheet: StudentSheetLink | null;
  spreadsheetId: string | null;
  sheetUrl: string | null;
  coachNote: CoachNote | null;
  today: string | null;
};
type ListResponse = { students: Row[]; sheetsConfigured: boolean };

/** 教練首頁上的「學生與試算表」：建立學生帳號、連結試算表、更改、解除連結、立即同步。 */
export function CoachStudents() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData(await api<ListResponse>("/api/coach/students"));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the student list after paint
    load().catch((caught) => setError(caught instanceof Error ? caught.message : "讀取失敗"));
  }, [load]);

  async function sync(studentId: string, savedFirst = false) {
    setBusy(`sync:${studentId}`);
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
      const detail = caught instanceof Error ? caught.message : "同步失敗";
      setError(savedFirst ? `試算表設定已儲存，但同步失敗：${detail}` : detail);
      await load().catch(() => undefined);
    } finally {
      setBusy(null);
    }
  }

  async function unlink(student: Row) {
    setBusy(`unlink:${student.id}`);
    setError(null);
    setMessage(null);
    try {
      await api("/api/coach/students", {
        method: "DELETE",
        body: JSON.stringify({ studentId: student.id }),
      });
      setConfirmId(null);
      setEditingId((current) => (current === student.id ? null : current));
      setMessage(`已解除${student.name}的試算表連結。帳號仍在，之後可以重新連結。`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "解除失敗");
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
            每位在學學員有自己的試算表。開啟試算表會開新分頁；覆核課表會切到那位學員的今日紀錄。
            {data ? ` 在學 ${data.students.filter((student) => student.active).length} 位。` : ""}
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
              className="grid gap-3 rounded-xl bg-white/[0.04] px-4 py-3 ring-1 ring-white/10"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {student.name}
                    {student.email ? <span className="ml-2 text-xs text-muted-foreground">{student.email}</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {student.sheetUrl ? "已連結個人試算表" : "尚未連結個人試算表"}
                    {student.active ? "" : " · 已停用"}
                    {student.sheet
                      ? ` · 同步分頁「${student.sheet.tab}」· ${
                          student.sheet.lastSyncedAt
                            ? `上次同步 ${formatTaipeiDateTime(student.sheet.lastSyncedAt)}`
                            : "尚未同步"
                        }`
                      : " · 未設定同步分頁"}
                    {student.today ? ` · 今天：${student.today}` : ""}
                  </p>
                  {student.sheet?.lastError ? (
                    <p className="text-xs text-destructive">{student.sheet.lastError}</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {student.sheetUrl ? (
                    <a
                      href={student.sheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                    >
                      開啟試算表 ↗
                    </a>
                  ) : null}
                  {student.active ? (
                    <a
                      href={`/coach?studentId=${encodeURIComponent(student.id)}`}
                      className="inline-flex h-11 items-center rounded-full border border-white/25 px-4 text-sm font-medium hover:bg-white/10"
                    >
                      覆核課表
                    </a>
                  ) : null}
                {student.sheet ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={busy !== null}
                      onClick={() => void sync(student.id)}
                    >
                      {busy === `sync:${student.id}` ? "同步中…" : "立即同步"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={busy !== null}
                      aria-expanded={editingId === student.id}
                      onClick={() => {
                        setConfirmId(null);
                        setEditingId((current) => (current === student.id ? null : student.id));
                      }}
                    >
                      {editingId === student.id ? "收起" : "更改"}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-11"
                      disabled={busy !== null}
                      onClick={() => {
                        setEditingId((current) => (current === student.id ? null : current));
                        setConfirmId((current) => (current === student.id ? null : student.id));
                      }}
                    >
                      刪除
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    disabled={busy !== null}
                    aria-expanded={editingId === student.id}
                    onClick={() => setEditingId((current) => (current === student.id ? null : student.id))}
                  >
                    {editingId === student.id ? "收起" : "連結試算表"}
                  </Button>
                )}
                </div>
              </div>
              {editingId === student.id ? (
                <EditSheetForm
                  student={student}
                  disabled={busy !== null}
                  onCancel={() => setEditingId(null)}
                  onSaved={async (syncAfter, saved) => {
                    setEditingId(null);
                    if (syncAfter) {
                      await sync(student.id, true);
                      return;
                    }
                    setMessage(`已更新${saved.name}的試算表設定（分頁「${saved.tab}」）。請按「立即同步」重新讀取課表。`);
                    await load();
                  }}
                />
              ) : null}
              {student.sheet && confirmId === student.id ? (
                <div className="grid gap-2 rounded-xl bg-destructive/10 px-3 py-3 ring-1 ring-destructive/30">
                  <p className="text-sm">
                    確定解除「{student.name}」的試算表連結？帳號與已匯入的課表會保留，只會移除分頁「{student.sheet.tab}」的設定，不會刪除 Google 試算表裡的資料。
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-10"
                      disabled={busy !== null}
                      onClick={() => void unlink(student)}
                    >
                      {busy === `unlink:${student.id}` ? "解除中…" : "確定解除"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10"
                      disabled={busy !== null}
                      onClick={() => setConfirmId(null)}
                    >
                      取消
                    </Button>
                  </div>
                </div>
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

function EditSheetForm({
  student,
  disabled,
  onCancel,
  onSaved,
}: {
  student: Row;
  disabled: boolean;
  onCancel: () => void;
  onSaved: (syncAfter: boolean, saved: { name: string; tab: string }) => Promise<void>;
}) {
  const [name, setName] = useState(student.name);
  const [email, setEmail] = useState(student.email ?? "");
  const [sheetUrl, setSheetUrl] = useState(
    student.sheet ? `https://docs.google.com/spreadsheets/d/${student.sheet.spreadsheetId}/edit` : "",
  );
  const [tab, setTab] = useState(student.sheet?.tab ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(syncAfter: boolean) {
    setBusy(true);
    setError(null);
    try {
      const saved = await api<{ name: string; tab: string }>("/api/coach/students", {
        method: "PATCH",
        body: JSON.stringify({ studentId: student.id, name, email, sheetUrl, tab }),
      });
      await onSaved(syncAfter, saved);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const syncAfter = submitter instanceof HTMLButtonElement && submitter.value !== "save";
        void submit(syncAfter);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="姓名" value={name} onChange={setName} required />
        <Field label="Email（登入帳號）" value={email} onChange={setEmail} type="email" required />
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label="試算表網址" value={sheetUrl} onChange={setSheetUrl} required placeholder="https://docs.google.com/spreadsheets/d/…" />
        <div className="grid gap-1.5">
          <Field label="分頁名稱" value={tab} onChange={setTab} required placeholder="例如：境界滅殺者.改" />
          <p className="text-xs text-muted-foreground">全形句點「．」與其他全形英數標點會自動改成半形。</p>
        </div>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" value="sync" className="h-11" disabled={busy || disabled}>
          {busy ? "儲存中…" : "儲存並同步"}
        </Button>
        <Button type="submit" value="save" variant="outline" className="h-11" disabled={busy || disabled}>
          只儲存
        </Button>
        <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={onCancel}>
          取消
        </Button>
      </div>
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
