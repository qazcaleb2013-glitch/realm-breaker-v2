"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Skeleton } from "@/components/shell";
import { VideoPlayer } from "@/components/video";
import { ReviewPanel } from "@/components/video-feedback";
import { api, useRemote } from "@/lib/client";
import type { QueueVideo } from "@/lib/video-review";

const md = (d: string) => d.slice(5).replace("-", "/");

/** 教練：待回饋影片，一支接一支看。送出或略過就跳下一支。 */
export default function VideoQueuePage() {
  const { data, error, reload } = useRemote(() => api<{ items: QueueVideo[] }>("/api/coach/video-queue"), "coach-video-queue");
  const [handled, setHandled] = useState<string[]>([]);
  const [count, setCount] = useState(0);
  if (!data) return (error ? <p className="py-10 text-center text-muted">{error}</p> : <Skeleton />);
  const left = data.items.filter((v) => !handled.includes(v.id));
  const v = left[0];
  const total = data.items.length;
  const next = (reviewed: boolean) => { setHandled((h) => [...h, v.id]); if (reviewed) setCount((n) => n + 1); window.scrollTo({ top: 0 }); };
  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">待回饋影片</h1>
        <Link href="/coach/overview" className="text-sm text-muted">← 總覽</Link>
      </div>
      {!v ? (
        <Card className="py-10 text-center">
          <p className="text-3xl">🎉</p>
          <p className="mt-2 font-semibold">{count ? `這次回饋了 ${count} 支，全部看完了` : "沒有待回饋的影片"}</p>
          {handled.length > count && <button type="button" onClick={() => { setHandled([]); void reload(); }} className="mt-3 text-sm text-brand underline">再看一次略過的</button>}
        </Card>
      ) : (
        <Card key={v.id} className="fade-up">
          <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
            <span>第 {handled.length + 1}／{total} 支・{v.studentName}・{md(v.date)}</span>
            <button type="button" onClick={() => next(false)} className="text-sm">略過 ›</button>
          </div>
          <p className="mt-1 text-lg font-bold">{v.exercise || "影片"}{v.best && <span className="ml-2 text-sm font-semibold text-muted">{v.topSet ? "Top set " : "最重 "}{v.best}</span>}</p>
          {v.note && <p className="text-sm text-muted">學員備註：{v.note}</p>}
          <VideoPlayer id={v.id} topSet={v.topSet} />
          <ReviewPanel videoId={v.id} review={null} startOpen onSaved={() => next(true)} />
          <Link href={`/coach?studentId=${v.studentId}`} className="mt-2 inline-block text-xs text-muted underline">看 {v.studentName} 的完整紀錄</Link>
        </Card>
      )}
    </div>
  );
}
