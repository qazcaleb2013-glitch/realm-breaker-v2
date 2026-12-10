"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { VideoToggle } from "@/components/video";
import { SaveStatus, type SaveState } from "@/components/save-status";
import { api, ApiError, useRemote } from "@/lib/client";
import { sendOrQueue } from "@/lib/outbox";
import { ISSUE_PRESETS, type FeedbackItem } from "@/lib/video-review";
import type { VideoReview } from "@/lib/types";

/** C8：常用評語模板，一點即填入評語框（可再編輯；框裡已有文字時接在後面）。 */
export const COMMENT_TEMPLATES = [
  "下去時膝蓋往外推，對準腳尖",
  "全程核心繃緊，不要洩氣",
  "槓鈴貼著身體走，別往前飄",
  "深度再下去一點，髖低於膝蓋",
  "起槓前先吸飽氣、把背繃緊",
  "鎖定時臀部夾緊、站直",
  "速度很穩，繼續保持",
  "這組做得很好，下次可以加一點重量",
] as const;

const md = (d: string) => d.slice(5).replace("-", "/");

function IssueChips({ issues }: { issues: string[] }) {
  if (!issues.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {issues.map((x) => <span key={x} className="rounded-full border border-warn/40 bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">{x}</span>)}
    </div>
  );
}

/** 學員今天頁最上面：教練看完影片的回饋，點「知道了」才消失。 */
export function VideoFeedbackCard() {
  const { data } = useRemote(() => api<{ items: FeedbackItem[] }>("/api/student/video-feedback"), "video-feedback");
  const [gone, setGone] = useState<string[]>([]);
  const items = (data?.items ?? []).filter((x) => !gone.includes(x.videoId));
  if (!items.length) return null;
  async function seen(ids: string[]) {
    setGone((g) => [...g, ...ids]);
    try { await sendOrQueue({ key: `video-seen:${ids.join("+")}`, method: "POST", url: "/api/student/video-feedback", body: { ids } }); } catch { /* 下次打開還會再出現 */ }
  }
  return (
    <Card className="fade-up border-warn/40 !p-0">
      <div className="flex items-baseline justify-between gap-2 px-4 pt-3">
        <h2 className="font-bold">🎥 教練看了你的影片</h2>
        {items.length > 1 && <button type="button" onClick={() => seen(items.map((x) => x.videoId))} className="text-xs text-muted underline">全部知道了</button>}
      </div>
      <ul className="divide-y divide-line">
        {items.map((it) => (
          <li key={it.videoId} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{it.exercise || "影片"}<span className="ml-2 text-xs font-normal text-muted">{md(it.date)} 的影片</span></p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${it.verdict === "good" ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"}`}>
                {it.verdict === "good" ? "✓ 動作 OK" : "⚠ 需要修正"}
              </span>
            </div>
            <IssueChips issues={it.issues} />
            {it.comment && <p className="mt-1.5 text-sm">{it.coachName}：{it.comment}</p>}
            <div className="mt-2 flex items-center justify-between gap-3">
              <VideoToggle id={it.videoId} label="▶ 再看一次影片" />
              <button type="button" onClick={() => seen([it.videoId])} className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-bg">知道了</button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** 練到這個動作時：最近一次影片教練說要修正的地方。 */
export function CoachTip({ tip }: { tip: FeedbackItem }) {
  return (
    <div className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
      <p className="text-xs font-semibold text-warn">⚠ 上次影片（{md(tip.date)}）教練提醒</p>
      <IssueChips issues={tip.issues} />
      {tip.comment && <p className="mt-1">{tip.comment}</p>}
    </div>
  );
}

/** 教練：看完影片給回饋。initialIssues：上一支影片帶過來的常用問題（影片佇列用）；onSavedDetail：送出成功時把這次的問題與評語交回呼叫端。 */
export function ReviewPanel({ videoId, review, onSaved, startOpen = false, initialIssues, onSavedDetail }: { videoId: string; review: VideoReview | null; onSaved: () => void; startOpen?: boolean; initialIssues?: string[]; onSavedDetail?: (r: { issues: string[]; comment: string }) => void }) {
  const [open, setOpen] = useState(startOpen);
  const [verdict, setVerdict] = useState<VideoReview["verdict"] | null>(review?.verdict ?? null);
  const [issues, setIssues] = useState<string[]>(review?.issues ?? initialIssues ?? []);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const toggle = (x: string) => setIssues((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]));
  const presets = [...ISSUE_PRESETS, ...issues.filter((x) => !(ISSUE_PRESETS as readonly string[]).includes(x))];
  /** 點模板：填入評語框；已有文字時用句號接在後面，點完還能再改。 */
  const applyTemplate = (t: string) => {
    setComment((prev) => {
      const p = prev.trim();
      if (!p) return t;
      if (p.length + t.length + 1 > 500) return prev;
      return /[。！？，、]$/.test(p) ? `${p}${t}` : `${p}。${t}`;
    });
  };

  async function save() {
    if (!verdict) return setError("請先選「動作 OK」或「需要修正」");
    setBusy(true); setError(""); setSaveState({ kind: "saving" });
    try {
      await api(`/api/videos/${videoId}/review`, { method: "POST", body: { verdict, issues, comment }, timeoutMs: 15000 });
      setSaveState({ kind: "saved", at: new Date() });
      onSavedDetail?.({ issues, comment });
      if (!startOpen) setOpen(false);
      onSaved();
    } catch (e) { setSaveState({ kind: "error", message: e instanceof ApiError ? e.message : "送出失敗，請再試一次" }); }
    finally { setBusy(false); }
  }

  if (!open) {
    return (
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs">
        {review ? (
          <>
            <span className={review.verdict === "good" ? "font-semibold text-ok" : "font-semibold text-warn"}>{review.verdict === "good" ? "✓ 已回饋：動作 OK" : `⚠ 已回饋：${review.issues.join("、") || "需要修正"}`}</span>
            <span className="text-muted">{review.seenAt ? "學員已讀" : "學員未讀"}</span>
            <button type="button" onClick={() => setOpen(true)} className="text-brand underline">修改</button>
          </>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-brand px-2.5 py-1 font-semibold text-brand">💬 給這支影片回饋</button>
        )}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-line bg-bg p-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setVerdict("good")} className={`rounded-lg border py-2 text-sm font-semibold ${verdict === "good" ? "border-ok bg-ok text-white" : "border-line"}`}>✓ 動作 OK</button>
        <button type="button" onClick={() => setVerdict("fix")} className={`rounded-lg border py-2 text-sm font-semibold ${verdict === "fix" ? "border-warn bg-warn text-white" : "border-line"}`}>⚠ 需要修正</button>
      </div>
      {error && <p className="mt-1 text-xs text-brand">{error}</p>}
      {verdict === "fix" && (
        <>
          <p className="mt-3 text-xs text-muted">哪裡有問題（可多選）</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {presets.map((x) => (
              <button key={x} type="button" onClick={() => toggle(x)}
                className={`rounded-full border px-2.5 py-1 text-xs ${issues.includes(x) ? "border-warn bg-warn/15 font-semibold text-warn" : "border-line"}`}>{x}</button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={30} placeholder="其他問題…" className="min-w-0 flex-1 rounded-md border border-line bg-card px-2 py-1.5 text-sm" />
            <button type="button" disabled={!custom.trim()} onClick={() => { const x = custom.trim(); if (x && !issues.includes(x)) setIssues([...issues, x]); setCustom(""); }} className="rounded-md border border-line px-3 text-sm disabled:opacity-40">加入</button>
          </div>
          <p className="mt-0.5 text-right text-[11px] text-muted">{custom.length}/30</p>
        </>
      )}
      <p className="mt-3 text-xs text-muted">常用評語（點一下填入，可再編輯）</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {COMMENT_TEMPLATES.map((t) => (
          <button key={t} type="button" onClick={() => applyTemplate(t)} className="rounded-full border border-line bg-card px-2.5 py-1 text-left text-xs">{t}</button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2}
        placeholder={verdict === "fix" ? "怎麼改（例：下去時膝蓋往外推，對準腳尖）" : "想對學員說的話（選填）"}
        className="mt-2 w-full rounded-md border border-line bg-card px-2 py-1.5 text-sm" />
      <p className="mt-0.5 text-right text-[11px] text-muted">{comment.length}/500</p>
      <SaveStatus state={saveState} onRetry={() => void save()} />
      <div className="mt-2 flex justify-end gap-2">
        {!startOpen && <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 text-sm text-muted">取消</button>}
        <button type="button" disabled={busy} onClick={save} className="rounded-md bg-brand px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "送出中…" : startOpen ? "送出，下一支 ›" : "送出，學員會收到提醒"}</button>
      </div>
    </div>
  );
}

/** 總覽頁：還有幾支影片待回饋。 */
export function VideoQueueCard() {
  const { data } = useRemote(() => api<{ items: { createdAt: string }[]; oldestDays: number }>("/api/coach/video-queue"), "coach-video-queue");
  const n = data?.items.length ?? 0;
  if (!n) return null;
  const waited = data?.oldestDays ?? 0;
  return (
    <a href="/coach/videos" className="block rounded-xl border border-warn/50 bg-card px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-bold">🎥 {n} 支影片待回饋</p>
          <p className="text-xs text-muted">{waited >= 1 ? `最舊的已等 ${waited} 天` : "都是今天傳的"}・一支接一支看，送出自動跳下一支</p>
        </div>
        <span className="shrink-0 rounded-full bg-brand px-3 py-1.5 text-sm font-semibold text-white">開始看 ›</span>
      </div>
    </a>
  );
}
