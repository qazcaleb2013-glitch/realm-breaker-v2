"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CoachChrome } from "@/components/coach-nav";
import { api } from "@/lib/api-client";
import type { CoachVideoCard } from "@/lib/coach/videos";
import type { VideoComment } from "@/lib/domain";
import { formatKg } from "@/lib/labels";

type Filter = "pending" | "all" | "replied";

function CommentThread({ setId, comments, onSaved }: { setId: string; comments: VideoComment[]; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      {comments.length === 0 ? <p className="text-[12px] text-muted-foreground">還沒有留言。</p> : comments.map((comment) => (
        <p key={comment.id} className="text-[12px]">
          <span className="text-muted-foreground">{comment.role === "coach" ? "教練" : "學生"} {comment.authorName} · </span>
          {comment.text}
        </p>
      ))}
      <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="寫給這位學生" className="min-h-16 rounded-lg border border-[#2a2a2f] bg-[#1c1c20] px-3 py-2 text-[15px]" />
      <button type="button" className="h-11 rounded-xl bg-brand text-[15px] text-black" onClick={() => {
        setError(null);
        void api(`/api/student/videos/${setId}/comments`, { method: "POST", body: JSON.stringify({ text }) })
          .then(() => { setText(""); onSaved(); })
          .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "沒有送出"));
      }}>送出留言</button>
      {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
    </div>
  );
}

export function CoachVideos() {
  const router = useRouter();
  const [rows, setRows] = useState<CoachVideoCard[] | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [error, setError] = useState<string | null>(null);

  function load() {
    return api<{ videos: CoachVideoCard[] }>("/api/coach/videos").then((data) => setRows(data.videos));
  }

  useEffect(() => {
    void load().catch((caught) => {
      if (caught instanceof Error && /登入|權限|教練/.test(caught.message)) router.replace("/");
      else setError(caught instanceof Error ? caught.message : "讀取失敗");
    });
  }, [router]);

  const visible = (rows ?? []).filter((row) => {
    if (filter === "pending") return !row.reviewed;
    if (filter === "replied") return row.reviewed;
    return true;
  });

  return (
    <CoachChrome title="影片">
      <div className="flex gap-2">
        {([["pending", "待看"], ["all", "全部"], ["replied", "已回覆"]] as const).map(([key, label]) => (
          <button key={key} type="button" className={`rounded-full border px-3 py-1 text-[12px] ${filter === key ? "border-brand text-brand" : "border-[#2a2a2f] text-muted-foreground"}`} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      {error ? <p className="text-[15px] text-destructive" role="alert">{error}</p> : null}
      {rows && visible.length === 0 ? <p className="text-[15px] text-muted-foreground">這個篩選沒有影片。只列出已經上傳的頂組或最重一組。</p> : null}
      <ul className="grid gap-3">
        {visible.map((row) => (
          <li key={row.setId} className="glass-card grid gap-2 px-4 py-3">
            <p className="text-[12px] text-muted-foreground">{row.date} · {row.studentName} · {row.reviewed ? "已回覆" : "待看"}</p>
            <p className="text-[15px]">{row.exercise}</p>
            <p className="rb-num text-[15px]">{formatKg(row.loadKg)}×{row.reps} @{formatKg(row.rpe)}</p>
            {row.mismatch ? <p className="text-[12px] text-destructive">{row.mismatch}</p> : null}
            <video controls preload="metadata" className="w-full rounded-lg bg-black" src={`/api/student/videos/${row.setId}`} />
            <CommentThread setId={row.setId} comments={row.comments} onSaved={() => void load()} />
          </li>
        ))}
      </ul>
    </CoachChrome>
  );
}
