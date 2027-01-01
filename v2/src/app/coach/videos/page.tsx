"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, PageHeader, Skeleton } from "@/components/shell";
import { VideoPlayer } from "@/components/video";
import { ReviewPanel } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import type { QueueVideo } from "@/lib/video-review";
import { VIDEO_ENABLED } from "@/lib/features";

const md = (d: string) => d.slice(5).replace("-", "/");

/** 略過的影片 id：只存 localStorage（不寫回伺服器），重整頁面不回到第一支。 */
const SKIPPED_KEY = "sl2_skipped_videos_v1";
function readSkipped(): string[] {
  try {
    const raw = localStorage.getItem(SKIPPED_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}
function writeSkipped(ids: string[]) {
  try { localStorage.setItem(SKIPPED_KEY, JSON.stringify(ids)); } catch { /* 無痕模式 */ }
}

export default function VideoQueuePage() {
  if (!VIDEO_ENABLED) return (
    <div className="space-y-3 py-10 text-center">
      <p className="text-muted">影片系統目前關閉中。</p>
      <Link href="/coach/overview" className="text-sm text-brand underline">← 回總覽</Link>
    </div>
  );
  return <VideoQueuePageInner />;
}

/** 教練：待回饋影片，一支接一支看。送出或略過就跳下一支。 */
function VideoQueuePageInner() {
  const { data, error, reload } = useRemote(() => api<{ items: QueueVideo[] }>("/api/coach/video-queue"), "coach-video-queue");
  const [handled, setHandled] = useState<string[]>([]);
  // 重整頁面：把之前略過的（且還在佇列裡的）接回來，不回到第一支。
  // lazy init 讀 localStorage，避免 effect 裡同步 setState（lint 會報錯）。
  const [skipped, setSkipped] = useState<string[]>(() => readSkipped());
  const [count, setCount] = useState(0);
  /** 上一支影片的常用問題，下一支自動帶入（若有）。 */
  const [lastIssues, setLastIssues] = useState<string[]>([]);
  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  const left = data.items.filter((v) => !handled.includes(v.id) && !skipped.includes(v.id));
  const v = left[0];
  const total = data.items.length;
  // 位置用佇列裡的實際序號算，重整接回略過的影片時也不會顯示成第 1 支。
  const pos = v ? data.items.findIndex((x) => x.id === v.id) + 1 : 0;
  const next = (reviewed: boolean) => {
    if (!reviewed) {
      const ids = [...skipped, v.id];
      setSkipped(ids);
      writeSkipped(ids);
    }
    setHandled((h) => [...h, v.id]); if (reviewed) setCount((n) => n + 1); window.scrollTo({ top: 0 });
  };
  const reviewAgain = () => { setHandled([]); setSkipped([]); writeSkipped([]); void reload(); };
  return (
    <div className="space-y-3 pb-6">
      <PageHeader
        kicker="VIDEOS"
        title="待回饋影片"
        right={
          <Link href="/coach/overview" className="inline-flex min-h-[44px] items-center text-[13px] text-[var(--text-secondary)]">
            ← 總覽
          </Link>
        }
      />
      {!v ? (
        <Card className="py-10 text-center">
          <p className="text-3xl">🎉</p>
          <p className="mt-2 font-semibold">{count ? `這次回饋了 ${count} 支，全部看完了` : "沒有待回饋的影片"}</p>
          {handled.length + skipped.length > count && <button type="button" onClick={reviewAgain} className="mt-3 text-sm text-brand underline">再看一次略過的</button>}
        </Card>
      ) : (
        <Card key={v.id} className="fade-up">
          <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
            <span>第 {pos}／{total} 支・{v.studentName}・{md(v.date)}</span>
            <button type="button" onClick={() => next(false)} className="text-sm">略過 ›</button>
          </div>
          <p className="mt-1 text-lg font-bold">{v.exercise || "影片"}</p>
          {v.setLine
            ? <p className="mt-1 inline-block rounded-lg bg-brand-soft px-2 py-1 text-sm font-semibold">🎥 這支影片：{v.setLine}</p>
            : v.sets.length > 0 && <p className="text-sm text-muted">這天這個動作做了：{v.sets.map((t, i) => `第${i + 1}組 ${t}`).join("　")}（這支影片沒有標是哪一組）</p>}
          {v.note && <p className="text-sm text-muted">學員備註：{v.note}</p>}
          <VideoPlayer id={v.id} topSet={v.topSet} />
          <ReviewPanel videoId={v.id} review={null} startOpen initialIssues={lastIssues} onSavedDetail={(r) => setLastIssues(r.issues)} onSaved={() => next(true)} />
          <Link href={`/coach?studentId=${v.studentId}`} className="mt-2 inline-block text-xs text-muted underline">看 {v.studentName} 的完整紀錄</Link>
        </Card>
      )}
    </div>
  );
}
