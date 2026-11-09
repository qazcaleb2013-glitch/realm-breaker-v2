"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import type { TodayPayload } from "@/lib/session-view";

/** 這一堂的「今天狀況」備註，以及教練的回覆。 */
export function DayNote({
  dayId,
  note,
  coachReply,
  onSaved,
}: {
  dayId: string;
  note: string;
  coachReply: string;
  onSaved: (payload: TodayPayload) => void;
}) {
  const [text, setText] = useState(note);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const next = await api<TodayPayload>("/api/student/day-note", {
        method: "POST",
        body: JSON.stringify({ dayId, text }),
      });
      onSaved(next);
      setMsg("已儲存");
    } catch (caught) {
      setMsg(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="今天狀況" className="glass-card grid gap-2 px-4 py-4">
      <h2 className="text-[15px] font-semibold">今天狀況</h2>
      <textarea
        value={text}
        maxLength={500}
        rows={3}
        placeholder="睡眠、疼痛、狀態…（選填）"
        onChange={(event) => setText(event.target.value)}
        className="w-full resize-none rounded-lg border border-border bg-transparent px-3 py-2 text-[15px] outline-none focus:border-brand"
      />
      <div className="flex items-center gap-3 text-[12px]">
        <button type="button" disabled={saving || text.trim() === note.trim()} onClick={() => void save()} className="font-semibold text-brand disabled:opacity-40">
          {saving ? "儲存中…" : "儲存"}
        </button>
        {msg ? <span className={msg === "已儲存" ? "text-success" : "text-destructive"}>{msg}</span> : null}
      </div>
      {coachReply ? (
        <p className="rounded-lg bg-black/5 px-3 py-2 text-[15px] leading-6">
          <span className="mr-2 text-[12px] text-muted-foreground">教練回覆</span>
          {coachReply}
        </p>
      ) : null}
    </section>
  );
}
