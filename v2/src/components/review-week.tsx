"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShareCardModal } from "@/components/share-card-modal";
import { Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { weekStart } from "@/lib/dates";
import { pastSetLabel } from "@/lib/effort";
import type { ReviewDay } from "@/lib/last-time";
import { formatStudentPrescriptionLines } from "@/lib/student-prescription";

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

/** 某一週（date 所在週的前一週）的課表與記錄（RB-16 混合方向零外框 1px 細線清單）。 */
export function ReviewWeek({ date }: { date: string }) {
  const { data, error } = useRemote(
    () => api<{ weekStart: string; days: ReviewDay[] }>(`/api/student/review?date=${date}`),
    `review|${date}`,
  );
  const router = useRouter();
  const [jumping, setJumping] = useState<string | null>(null);
  const [jumpError, setJumpError] = useState("");
  const [shareDayId, setShareDayId] = useState<string | null>(null);

  /** S7：跳到今天頁對應那天；動作 id 寫進 sessionStorage，今天頁載入後自動捲到該動作。 */
  async function editItem(d: ReviewDay, exercise: string) {
    const key = `${d.date}|${exercise}`;
    setJumping(key);
    setJumpError("");
    try {
      const dayId = await resolveDayId(d.date);
      if (!dayId) throw new Error("找不到那一天的課表");
      const day = await api<DayLookup>(`/api/student/day?dayId=${dayId}`);
      const rx = (day.prescriptions ?? []).find((p) => p.exercise === exercise);
      if (rx) {
        try {
          sessionStorage.setItem("sl2_jump_rx", rx.id);
        } catch {
          /* 無痕模式就只跳天，不捲動 */
        }
      }
      router.push(`/student?dayId=${dayId}`);
    } catch (e) {
      setJumpError(e instanceof Error ? e.message : "跳轉失敗，請到今天頁用上方 D1、D2 切換");
    } finally {
      setJumping(null);
    }
  }

  if (!data) return error ? <p className="py-6 text-center text-sm text-[var(--text-muted)]">{error}</p> : <Skeleton rows={2} />;
  if (data.days.length === 0) {
    return (
      <div className="border-b border-[var(--rule)] py-8 text-center text-sm text-[var(--text-muted)]">
        這一週沒有課表紀錄。
      </div>
    );
  }

  return (
    <div className="divide-y divide-[var(--rule)]">
      {jumpError && (
        <p className="py-2 text-xs font-medium text-[var(--accent)]" role="alert">
          {jumpError}
        </p>
      )}
      {data.days.map((d) => (
        <article key={d.date} className="py-4 first:pt-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[11.5px] text-[var(--text-muted)]">{d.date.slice(5).replace("-", "/")}</p>
              <h3 className="mt-0.5 truncate text-[16px] font-semibold text-[var(--text-primary)]">
                {d.label}
                {d.title ? ` ${d.title}` : ""}
              </h3>
            </div>
            {d.isDone && d.dayId && (
              <button
                type="button"
                onClick={() => setShareDayId(d.dayId)}
                className="rb-touch-btn h-11 shrink-0 px-3.5 text-xs font-medium"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 15V4" />
                  <path d="M8 8l4-4 4 4" />
                  <path d="M5 14v4.5A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5V14" />
                </svg>
                <span>打卡圖</span>
              </button>
            )}
          </div>

          <ul className="mt-3.5 space-y-3">
            {d.items.map((it) => {
              const firstWorking = it.logged.find((s) => s.isWorking);
              const rxLines = formatStudentPrescriptionLines(it, { topKgLogged: firstWorking?.loadKg ?? null });
              return (
              <li key={it.exercise} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-[var(--text-primary)]">{it.exercise}</span>
                    {it.isMain && (
                      <span className="ml-1.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">主項</span>
                    )}
                    {rxLines.length === 1 && (
                      <span className="ml-2 break-words font-mono text-[11.5px] text-[var(--text-muted)]">
                        {rxLines[0].text}
                      </span>
                    )}
                  </div>
                  {it.logged.length > 0 && (
                    <button
                      type="button"
                      onClick={() => editItem(d, it.exercise)}
                      disabled={jumping !== null}
                      aria-label={`修改 ${it.exercise} 的記錄`}
                      className="min-h-8 shrink-0 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                    >
                      {jumping === `${d.date}|${it.exercise}` ? "跳轉中…" : "修改"}
                    </button>
                  )}
                </div>
                {rxLines.length > 1 && (
                  <div className="mt-1 space-y-0.5 font-mono text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                    {rxLines.map((line) => (
                      <p key={line.key} className="break-words">
                        {line.text}
                      </p>
                    ))}
                  </div>
                )}
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[12.5px] leading-relaxed tabular-nums text-[var(--text-secondary)]">
                  {it.logged.length ? (
                    it.logged.map((x, i) => (
                      <span key={i} className="whitespace-nowrap">
                        {x.isWorking ? "" : "熱身 "}
                        {pastSetLabel(it.effort, x)}
                      </span>
                    ))
                  ) : (
                    <span className="font-sans text-xs text-[var(--text-dim)]">沒有記錄</span>
                  )}
                </p>
              </li>
              );
            })}
          </ul>

          {d.note && (
            <p className="mt-3 text-xs leading-relaxed text-[var(--text-muted)]">
              筆記：{d.note}
            </p>
          )}
        </article>
      ))}
      {shareDayId && <ShareCardModal dayId={shareDayId} onClose={() => setShareDayId(null)} />}
    </div>
  );
}
