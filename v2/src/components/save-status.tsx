"use client";
import { useState } from "react";

/** 統一儲存狀態語言（A3）：全站共用，不要各頁自己發明一套。
 * saved 顯示時間、queued 顯示待上傳數量、error 顯示重試按鈕。 */
export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: Date }
  | { kind: "queued"; count: number }
  | { kind: "error"; message: string };

export function saveStateText(s: SaveState): string {
  switch (s.kind) {
    case "idle": return "";
    case "saving": return "儲存中…";
    case "saved": return `已儲存 ${s.at.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit" })}`;
    case "queued": return `待上傳 ${s.count} 項（離線，已排隊）`;
    case "error": return `儲存失敗：${s.message}`;
  }
}

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  if (state.kind === "idle") return null;
  const color =
    state.kind === "saved" ? "text-green-700 dark:text-green-400"
    : state.kind === "error" ? "text-red-700 dark:text-red-400"
    : "text-amber-700 dark:text-amber-400";
  return (
    <p className={`text-xs ${color}`} role="status" aria-live="polite">
      {saveStateText(state)}
      {state.kind === "error" && onRetry ? (
        <button type="button" className="ml-2 underline" onClick={onRetry}>點此重試</button>
      ) : null}
    </p>
  );
}

/** 頁面內確認框（A1）：取代 window.confirm / alert / prompt，手機上可用。 */
export function ConfirmDialog({
  open, title, body, confirmLabel = "確定", cancelLabel = "取消",
  danger = false, requireText, onConfirm, onCancel,
}: {
  open: boolean; title: string; body: string; confirmLabel?: string; cancelLabel?: string;
  danger?: boolean; requireText?: string; onConfirm: (input?: string) => void; onCancel: () => void;
}) {
  const [input, setInput] = useState("");
  if (!open) return null;
  const ok = !requireText || input.trim() === requireText;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 pb-[calc(16px+var(--rb-safe-bottom))]" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
        <h2 className="text-base font-bold">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed">{body}</p>
        {requireText ? (
          <label className="mt-3 block text-sm">
            請輸入「{requireText}」確認
            <input
              className="mt-1 w-full rounded-lg border px-3 py-2"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={requireText}
            />
          </label>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rounded-lg border px-4 py-2" onClick={onCancel}>{cancelLabel}</button>
          <button
            type="button"
            disabled={!ok}
            className={`rounded-lg px-4 py-2 text-white disabled:opacity-50 ${danger ? "bg-red-600" : "bg-orange-600"}`}
            onClick={() => { onConfirm(input); setInput(""); }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
