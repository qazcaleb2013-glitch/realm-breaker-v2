"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShareCardModal } from "@/components/share-card-modal";
import { Card, Skeleton } from "@/components/shell";
import { api, kg, useRemote } from "@/lib/client";
import { weekStart } from "@/lib/dates";
import { pastSetLabel, targetLabel } from "@/lib/effort";
import type { ReviewDay } from "@/lib/last-time";

/** 跳轉查表用：只需要日期、那週的 D 幾、上一週、課表動作。 */
interface DayLookup {
  date: string;
  weekDays?: { id: string; date: string; dayNo: number }[];
  prevWeekDayId?: string | null;
  prescriptions?: { id: string; exercise: string }[];
}
/** S7：用現有 /api/student/day 從「目前那天」往前翻週，找到目標日期的 dayId。 */
async function resolveDayId(date: string): Promise<string | null> {
  const targetWeek = weekStart(date);
  let cur = await api<DayLookup>("/api/student/day");
  for (let i = 0; i < 60; i++) {
    const w = weekStart(cur.date);
    if (w === targetWeek) return (cur.weekDays ?? []).find((d) => d.date === date)?.id ?? null;
    if (w < targetWeek || !cur.prevWeekDayId) return null;
    cur = await api<DayLookup>(`/api/student/day?dayId=${cur.prevWeekDayId}`);
  }
  return null;
}

/** 某一週（date 所在週的前一週）的課表與自己的記錄，唯讀；每組有「修改」可跳回今天頁改。 */
export function ReviewWeek({ date }: { date: string }) {
  const { data, error } = useRemote(() => api<{ weekStart: string; days: ReviewDay[] }>(`/api/student/review?date=${date}`), `review|${date}`);
  const router = useRouter();
  const [jumping, setJumping] = useState<string | null>(null);
  const [jumpError, setJumpError] = useState("");
  const [shareDayId, setShareDayId] = useState<string | null>(null);
  /** S7：跳到今天頁對應那天；動作 id 寫進 sessionStorage，今天頁載入後自動捲到該動作。 */
  async function editItem(d: ReviewDay, exercise: string) {
    const key = `${d.date}|${exercise}`;
    setJumping(key); setJumpError("");
    try {
      const dayId = await resolveDayId(d.date);
      if (!dayId) throw new Error("找不到那一天的課表");
      const day = await api<DayLookup>(`/api/student/day?dayId=${dayId}`);
      const rx = (day.prescriptions ?? []).find((p) => p.exercise === exercise);
      if (rx) { try { sessionStorage.setItem("sl2_jump_rx", rx.id); } catch { /* 無痕模式就只跳天，不捲動 */ } }
      router.push(`/student?dayId=${dayId}`);
    } catch (e) {
      setJumpError(e instanceof Error ? e.message : "跳轉失敗，請到今天頁用上方 D1、D2 切換");
    } finally { setJumping(null); }
  }
  if (!data) return (error ? <p className="py-4 text-center text-sm text-muted">{error}</p> : <Skeleton rows={2} />);
  if (data.days.length === 0) return <Card className="mt-2 text-sm text-muted">這一週沒有課表。</Card>;
  return (
    <div className="mt-2 space-y-3">
      {jumpError && <p className="text-xs text-brand" role="alert">{jumpError}</p>}
      {data.days.map((d) => (
        <Card key={d.date}>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-sm font-bold">{d.label}　<span className="font-normal text-muted">{d.title}</span></p>
            {d.isDone && d.dayId && (
              // RB-16：每天都有，所以改成低調的小按鈕，不再一張卡一顆橘色大鈕
              <button
                type="button"
                onClick={() => setShareDayId(d.dayId)}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-bold text-muted hover:border-brand/50 hover:text-brand"
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" /></svg>
                <span>打卡圖</span>
              </button>
            )}
          </div>
          <ul className="mt-2 space-y-2.5">
            {d.items.map((it) => (
              <li key={it.exercise} className="text-sm">
                <p><b>{it.exercise}</b>
                  {it.isMain && <span className="ml-1.5 rounded border border-line bg-sub px-1.5 py-0.5 align-middle text-[10px] font-semibold text-muted">主項</span>}
                  <span className="ml-2 text-xs text-muted">{it.sets}×{it.reps}　{targetLabel(it.effort, it.targetRpe, it.targetRir)}{it.loadMaxKg > it.loadMinKg ? `　區間 ${kg(it.loadMinKg)} 至 ${kg(it.loadMaxKg)} kg` : ""}</span>
                  {it.logged.length > 0 && (
                    <button type="button" onClick={() => editItem(d, it.exercise)} disabled={jumping !== null}
                      aria-label={`修改 ${it.exercise} 的記錄`}
                      className="ml-2 text-xs font-semibold text-muted underline-offset-2 hover:text-brand hover:underline disabled:opacity-50">
                      {jumping === `${d.date}|${it.exercise}` ? "跳轉中…" : "修改"}
                    </button>
                  )}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs leading-relaxed">
                  {it.logged.length ? it.logged.map((x, i) => <span key={i} className="whitespace-nowrap">{x.isWorking ? "" : "熱身 "}{pastSetLabel(it.effort, x)}</span>) : <span className="text-muted">沒有記錄</span>}
                </p>
              </li>
            ))}
          </ul>
          {d.note && <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-xs"><b>訓練筆記　</b>{d.note}</p>}
        </Card>
      ))}
      {shareDayId && <ShareCardModal dayId={shareDayId} onClose={() => setShareDayId(null)} />}
    </div>
  );
}

