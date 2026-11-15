"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import type { DiscussionPayload } from "@/lib/discussion";
import type { Role } from "@/lib/domain";
import { formatTaipeiDateTime } from "@/lib/labels";

/**
 * 問題討論。學生與教練共用：學生從「課表」頁發問，教練在該學員頁回覆。
 * `dayId` 有值時，發問可勾選「附上這一堂」。
 */
export function DiscussionThread({
  role,
  studentId,
  dayId,
  dayLabel,
  onChanged,
}: {
  role: Role;
  /** 教練端必填：要看哪位學員 */
  studentId?: string;
  dayId?: string;
  dayLabel?: string;
  onChanged?: (payload: DiscussionPayload) => void;
}) {
  const endpoint = role === "coach" ? "/api/coach/discussion" : "/api/student/discussion";
  const [data, setData] = useState<DiscussionPayload | null>(null);
  const [text, setText] = useState("");
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const query = role === "coach" ? `?studentId=${encodeURIComponent(studentId ?? "")}` : "";
    const payload = await api<DiscussionPayload>(`${endpoint}${query}`);
    setData(payload);
    onChanged?.(payload);
  }, [endpoint, onChanged, role, studentId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the thread after paint
    load().catch((caught) => setError(caught instanceof Error ? caught.message : "讀取失敗"));
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [data?.messages.length]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const payload = await api<DiscussionPayload>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          text,
          ...(role === "coach" ? { studentId } : {}),
          ...(attach && dayId ? { dayId } : {}),
        }),
      });
      setData(payload);
      onChanged?.(payload);
      setText("");
      setAttach(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "送出失敗");
    } finally {
      setBusy(false);
    }
  }

  const messages = data?.messages ?? [];
  return (
    <section aria-label="問題討論" className="glass-card grid gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">問題討論</h2>
        {role === "coach" && data && data.unanswered > 0 ? (
          <span className="text-xs font-medium text-destructive">{data.unanswered} 則待回覆</span>
        ) : null}
      </div>
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {role === "coach" ? "這位學員還沒有提問。" : "有問題直接問教練，例如動作、疼痛或重量。教練回覆後會顯示在這裡。"}
        </p>
      ) : (
        <ul className="grid max-h-80 gap-2 overflow-y-auto pr-1">
          {messages.map((message) => {
            const mine = message.authorRole === role;
            return (
              <li key={message.id} className={`grid gap-1 ${mine ? "justify-items-end" : "justify-items-start"}`}>
                <p className="text-[12px] text-muted-foreground">
                  {message.authorRole === "coach" ? "教練" : message.authorName} · {formatTaipeiDateTime(message.createdAt)}
                  {message.dayLabel ? ` · ${message.dayLabel}` : ""}
                  {message.exercise ? ` · ${message.exercise}` : ""}
                </p>
                <p
                  className={`max-w-[85%] whitespace-pre-line rounded-xl px-3 py-2 text-[15px] leading-6 ${
                    message.authorRole === "coach" ? "bg-black/5" : "bg-brand/10"
                  }`}
                >
                  {message.text}
                </p>
              </li>
            );
          })}
          <div ref={endRef} />
        </ul>
      )}
      <textarea
        value={text}
        maxLength={1000}
        rows={3}
        aria-label={role === "coach" ? "回覆學員" : "問教練"}
        placeholder={role === "coach" ? "回覆這位學員…" : "寫下你的問題…"}
        onChange={(event) => setText(event.target.value)}
        className="w-full resize-none rounded-lg border border-border bg-transparent px-3 py-2 text-[15px] outline-none focus:border-brand"
      />
      {role === "student" && dayId ? (
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <input type="checkbox" checked={attach} onChange={(event) => setAttach(event.target.checked)} />
          附上這一堂{dayLabel ? `（${dayLabel}）` : ""}
        </label>
      ) : null}
      <div className="flex items-center gap-3 text-[12px]">
        <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} className="font-semibold text-brand disabled:opacity-40">
          {busy ? "送出中…" : role === "coach" ? "回覆" : "送出提問"}
        </button>
        {error ? <span className="text-destructive">{error}</span> : null}
      </div>
    </section>
  );
}
