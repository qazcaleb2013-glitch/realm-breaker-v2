"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api-client";
import type { CoachNote, StudentSheetLink } from "@/lib/domain";
import { CANONICAL_HEADER, type ScheduleFormatReport } from "@/lib/schedule-format";
import { formatTaipeiDateTime } from "@/lib/labels";
import { SHEETS_SETUP_HINT, WEEK_TAB } from "@/lib/week-tab";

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
type SyncResult = {
  todayKey: string | null;
  imported: number;
  notes: string[];
  weekNo: number | null;
  weekStart: string;
};

function describeSync(name: string, result: SyncResult): string {
  const note = result.notes.find((item) => item.includes("週")) ?? "";
  if (result.imported === 0) {
    return `已看過${name}的「${WEEK_TAB}」，沒有匯入課表。${note}`.trim();
  }
  const today = result.todayKey?.match(/^w(\d+)d(\d+)$/);
  const todayText = today ? `，今天對到第 ${today[1]} 週第 ${today[2]} 天` : "";
  return `已同步${name}的${WEEK_TAB}：匯入 ${result.imported} 堂${todayText}。${note}`.trim();
}

/** 教練首頁上的「學生與試算表」：建立學生帳號、連結試算表、同步「本週」。 */
export function CoachStudents() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState("");
  const [weekNo, setWeekNo] = useState("");
  const [csvFor, setCsvFor] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");

  const load = useCallback(async () => {
    setData(await api<ListResponse>("/api/coach/students"));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the student list after paint
    load().catch((caught) => setError(caught instanceof Error ? caught.message : "讀取失敗"));
  }, [load]);

  function syncPayload(extra: Record<string, unknown>) {
    return {
      ...extra,
      ...(weekStart ? { weekStart } : {}),
      ...(weekNo.trim() ? { weekNo: Number(weekNo) } : {}),
    };
  }

  async function sync(studentId: string, savedFirst = false, csv?: string) {
    setBusy(`sync:${studentId}`);
    setError(null);
    setMessage(null);
    try {
      const result = await api<SyncResult>("/api/coach/sheet-sync", {
        method: "POST",
        body: JSON.stringify(syncPayload({ studentId, ...(csv != null ? { csv } : {}) })),
      });
      const student = data?.students.find((item) => item.id === studentId);
      setMessage(describeSync(student?.name ?? "學員", result));
      if (csv != null) {
        setCsvFor(null);
        setCsvText("");
      }
      await load();
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : "同步失敗";
      setError(savedFirst ? `試算表設定已儲存，但同步失敗：${detail}` : detail);
      await load().catch(() => undefined);
    } finally {
      setBusy(null);
    }
  }

  async function convertCsv() {
    setError(null);
    try {
      const result = await api<{ csv: string }>("/api/coach/schedule-format", {
        method: "POST",
        body: JSON.stringify({ csv: csvText }),
      });
      setCsvText(result.csv);
      setMessage("已轉成標準格式。確認內容後，貼回試算表的「本週」，或直接按「匯入這份 CSV」。");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "轉換失敗");
    }
  }

  async function syncAll() {
    setBusy("sync:all");
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ results: { name: string; error?: string; imported?: number }[] }>("/api/coach/sheet-sync", {
        method: "POST",
        body: JSON.stringify(syncPayload({ all: true })),
      });
      const failed = result.results.filter((item) => item.error);
      const imported = result.results.reduce((sum, item) => sum + (item.imported ?? 0), 0);
      setMessage(
        result.results.length === 0
          ? "沒有已連結試算表的學員。"
          : `已處理 ${result.results.length} 位，共匯入 ${imported} 堂。`,
      );
      if (failed.length) setError(failed.map((item) => `${item.name}：${item.error}`).join(" "));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "同步失敗");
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
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            課表只讀試算表分頁「{WEEK_TAB}」。同步會替換這位學員這個日曆週的試算表課，不會改其他學員，也不會清掉準備度或別天的組數。
            {data ? ` 在學 ${data.students.filter((student) => student.active).length} 位。` : ""}
          </p>
        </div>
        <Button type="button" className="h-11" onClick={() => setFormOpen((open) => !open)}>
          {formOpen ? "收起" : "新增學生"}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          <span>週起始日（第 1 天，空白＝台北本週一）</span>
          <Input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} className="h-11 md:text-base" />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span>指定週次（空白＝自動）</span>
          <Input
            inputMode="numeric"
            value={weekNo}
            placeholder="例如 6"
            onChange={(event) => setWeekNo(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
            className="h-11 md:text-base"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="h-11"
          disabled={busy !== null || !data?.sheetsConfigured}
          onClick={() => void syncAll()}
        >
          {busy === "sync:all" ? "同步中…" : "同步全部學員的本週"}
        </Button>
        <a
          href="/api/coach/schedule-format?template=1"
          className="inline-flex h-11 items-center rounded-full border border-border px-4 text-sm font-medium hover:bg-black/5"
        >
          下載標準課表範本
        </a>
      </div>
      {data ? <FormatSummary students={data.students} /> : null}

      {data && !data.sheetsConfigured ? (
        <p className="rounded-xl bg-brand/10 px-3 py-2.5 text-sm leading-6 ring-1 ring-brand/40">{SHEETS_SETUP_HINT}</p>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">
          已可直接讀取試算表。14 位學員的「{WEEK_TAB}」都在各自的表上。按「同步全部學員的本週」，或對某一位貼上 CSV。不會改寫 Google 試算表。
        </p>
      )}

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
                      ? ` · 同步分頁「${WEEK_TAB}」· ${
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
                  <FormatBadge format={student.sheet?.format} />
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
                {student.sheet || student.spreadsheetId ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={busy !== null || !data.sheetsConfigured}
                      onClick={() => void sync(student.id)}
                    >
                      {busy === `sync:${student.id}` ? "同步中…" : "同步本週"}
                    </Button>
                    {student.sheet?.format && !student.sheet.format.canonical ? (
                      <a
                        href={`/api/coach/schedule-format?studentId=${encodeURIComponent(student.id)}`}
                        className="inline-flex h-11 items-center rounded-full border border-border px-4 text-sm font-medium hover:bg-black/5"
                      >
                        轉成標準格式
                      </a>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={busy !== null}
                      aria-expanded={csvFor === student.id}
                      onClick={() => {
                        setCsvFor((current) => (current === student.id ? null : student.id));
                        setCsvText("");
                      }}
                    >
                      {csvFor === student.id ? "收起 CSV" : "貼上本週 CSV"}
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
                    setMessage(`已更新${saved.name}的試算表。同步分頁是「${WEEK_TAB}」，請按「同步本週」。`);
                    await load();
                  }}
                />
              ) : null}
              {csvFor === student.id ? (
                <form
                  className="grid gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void sync(student.id, false, csvText);
                  }}
                >
                  <label className="grid gap-1.5 text-sm" htmlFor={`csv-${student.id}`}>
                    貼上「{WEEK_TAB}」分頁的 CSV（檔案 → 下載 → 逗號分隔值）
                    <Textarea
                      id={`csv-${student.id}`}
                      value={csvText}
                      onChange={(event) => setCsvText(event.target.value)}
                      rows={6}
                      className="min-h-28 font-mono text-xs"
                      placeholder={"WEEK 1\nDAY 1\n動作,組數,次數,目標RPE,建議重量"}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" className="h-11" disabled={busy !== null || !csvText.trim()}>
                      {busy === `sync:${student.id}` ? "匯入中…" : "匯入這份 CSV"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={busy !== null || !csvText.trim()}
                      onClick={() => void convertCsv()}
                    >
                      轉成標準格式（不匯入）
                    </Button>
                  </div>
                </form>
              ) : null}
              {student.sheet && confirmId === student.id ? (
                <div className="grid gap-2 rounded-xl bg-destructive/10 px-3 py-3 ring-1 ring-destructive/30">
                  <p className="text-sm">
                    確定解除「{student.name}」的試算表連結？帳號與已匯入的課表會保留，只會移除「{WEEK_TAB}」的同步設定，不會刪除 Google 試算表裡的資料。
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ todayKey: string | null; syncError: string | null }>("/api/coach/students", {
        method: "POST",
        body: JSON.stringify({ name, email, password, sheetUrl }),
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
      <Field label="試算表網址（選填）" value={sheetUrl} onChange={setSheetUrl} placeholder="https://docs.google.com/spreadsheets/d/…" />
      <p className="text-xs leading-5 text-muted-foreground">有填網址時，會同步固定分頁「{WEEK_TAB}」。</p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-11" disabled={busy}>
        {busy ? "建立中…" : "建立帳號並同步本週"}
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
    student.sheetUrl ?? (student.sheet ? `https://docs.google.com/spreadsheets/d/${student.sheet.spreadsheetId}/edit` : ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(syncAfter: boolean) {
    setBusy(true);
    setError(null);
    try {
      const saved = await api<{ name: string; tab: string }>("/api/coach/students", {
        method: "PATCH",
        body: JSON.stringify({ studentId: student.id, name, email, sheetUrl }),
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
      <Field label="試算表網址" value={sheetUrl} onChange={setSheetUrl} required placeholder="https://docs.google.com/spreadsheets/d/…" />
      <p className="text-xs leading-5 text-muted-foreground">同步分頁固定為「{WEEK_TAB}」，不用再填舊的週期分頁名稱。</p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" value="sync" className="h-11" disabled={busy || disabled}>
          {busy ? "儲存中…" : "儲存並同步本週"}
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

function FormatBadge({ format }: { format: ScheduleFormatReport | undefined }) {
  if (!format) return <p className="text-xs text-muted-foreground">課表格式：尚未檢查（同步後顯示）</p>;
  if (format.canonical) {
    return <p className="text-xs text-success">課表格式：標準格式 · {format.sessions} 堂／{format.exercises} 個動作</p>;
  }
  return (
    <div className="grid gap-0.5 text-xs">
      <p className="font-medium text-destructive">課表格式：需要整理（{format.issues.length} 項）</p>
      <ul className="list-disc pl-4 text-muted-foreground">
        {format.issues.map((issue) => (
          <li key={issue}>{issue}</li>
        ))}
      </ul>
    </div>
  );
}

function FormatSummary({ students }: { students: Row[] }) {
  const active = students.filter((student) => student.active && (student.sheet || student.spreadsheetId));
  const checked = active.filter((student) => student.sheet?.format);
  const standard = checked.filter((student) => student.sheet?.format?.canonical).length;
  if (active.length === 0) return null;
  return (
    <p className="text-sm leading-6 text-muted-foreground">
      課表格式：{standard} / {active.length} 位已是標準格式
      {checked.length < active.length ? `（${active.length - checked.length} 位尚未同步檢查）` : ""}。
      標準格式是 WEEK n ／ DAY n 分段，每段表頭固定為「{CANONICAL_HEADER.join("、")}」。
    </p>
  );
}
