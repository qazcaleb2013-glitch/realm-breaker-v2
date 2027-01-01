"use client";

import { useState } from "react";
import { Card } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { FATIGUE_LABEL, type FatigueLevel, type TeamFatigue } from "@/lib/fatigue";
import type { PlanLight, StudentPlanStatus } from "@/lib/plan-status";

export interface PlanStatusData {
  week: string;
  settling: boolean;
  students: StudentPlanStatus[];
  fatigue: TeamFatigue;
}

/** 混合方向狀態圓點色（6px 實心點） */
export const LIGHT_DOT: Record<PlanLight, string> = {
  green: "bg-[var(--status-ok)]",
  yellow: "bg-[var(--status-watch)]",
  red: "bg-[var(--status-alert)]",
};
const LIGHT_NAME: Record<PlanLight, string> = { green: "排好了", yellow: "排了一部分", red: "還沒排" };

/** 排課燈號：平常看本週，週六晚上起看下週；附最近一次結算週的整體疲勞。 */
export function usePlanStatus() {
  const { data, reload } = useRemote(() => api<PlanStatusData>("/api/coach/plan-status"), "plan-status|by-calendar");
  return { data, reload };
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

function detail(s: StudentPlanStatus): string {
  if (s.light === "red") return s.expected ? `還沒排（之前每週 ${s.expected} 天）` : "還沒排";
  const parts: string[] = [];
  if (s.missingDayNos.length) parts.push(`缺 ${s.missingDayNos.map((n) => `D${n}`).join("、")}`);
  if (s.emptyDayNos.length) parts.push(`${s.emptyDayNos.map((n) => `D${n}`).join("、")} 還沒排動作`);
  if (s.light === "green") return `${s.planned} 天都排好了`;
  return parts.join(" · ");
}

const LEVEL_TONE: Record<FatigueLevel, string> = {
  tired: "text-[var(--accent)]",
  watch: "text-[var(--text-secondary)]",
  ok: "text-[var(--text-primary)]",
  none: "text-[var(--text-muted)]",
};

function FatigueSummary({ fatigue, settling }: { fatigue: TeamFatigue; settling: boolean }) {
  const flagged = fatigue.students.filter((s) => s.level === "tired" || s.level === "watch");
  const levels = (["tired", "watch", "ok", "none"] as const).filter((l) => fatigue.counts[l] > 0);
  return (
    <details key={String(settling)} open={settling} className="border-t border-[var(--rule)] pt-3">
      <summary className="cursor-pointer select-none text-[12.5px]">
        <span className="font-semibold text-[var(--text-primary)]">{settling ? "本週" : "上週"}整體疲勞</span>
        <span className="text-[var(--text-muted)]">（{md(fatigue.week)} 起）</span>
        <span className="mt-1 block font-mono text-[12px]">
          {levels.map((l) => (
            <span key={l} className={`mr-3 font-medium ${LEVEL_TONE[l]}`}>
              {FATIGUE_LABEL[l]} {fatigue.counts[l]}
            </span>
          ))}
        </span>
      </summary>
      {flagged.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-[12.5px]">
          {flagged.map((s) => (
            <li key={s.studentId}>
              <span className="font-semibold text-[var(--text-primary)]">{s.name}</span>{" "}
              <span className={`font-medium ${LEVEL_TONE[s.level]}`}>{FATIGUE_LABEL[s.level]}</span>
              <span className="block text-[12px] text-[var(--text-muted)]">{s.reasons.join("；")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">沒有人出現疲勞訊號。</p>
      )}
      <p className="mt-2 text-[11px] text-[var(--text-muted)]">
        每位學員對照自己前 4 週：主項 RPE、總噸位、課後體感、不適回報與恢復數據。1 項訊號為留意，2 項以上為偏累。
      </p>
    </details>
  );
}

/**
 * 排課燈號列（RB-16 混合方向）：
 * - 全部排好時收成極簡一行細線文字，不佔版面；
 * - 有學員待排時顯示 6px 信號橘點提醒，點擊展開詳細名單與整體疲勞。
 */
export function PlanStatusPill({
  data,
  onOpen,
}: {
  data: PlanStatusData | null;
  onOpen: (studentId: string, week: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const total = data.students.length;
  const doneCount = data.students.filter((s) => s.light === "green").length;
  const todoCount = total - doneCount;
  const hasRed = data.students.some((s) => s.light === "red");
  const allSet = todoCount === 0;
  const dotCls = allSet
    ? "bg-[var(--status-ok)]"
    : hasRed
      ? "bg-[var(--status-alert)]"
      : "bg-[var(--status-watch)]";

  return (
    <div className="border-b border-[var(--rule)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 py-2 text-left text-[12.5px] transition hover:text-[var(--text-primary)]"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-[6px] w-[6px] shrink-0 rounded-full ${dotCls}`} aria-hidden="true" />
          <span className={allSet ? "text-[var(--text-muted)]" : "font-medium text-[var(--text-primary)]"}>
            {data.settling ? "下週" : "本週"}排課
          </span>
          <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
            {allSet ? `${doneCount}/${total} 全部排好` : `${doneCount}/${total} 已排好 · ${todoCount} 位待排`}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11.5px] text-[var(--text-muted)]">
          {open ? "收起 ▴" : "明細 ▾"}
        </span>
      </button>

      {open && (
        <div className="pb-3">
          <PlanStatusCard
            data={data}
            onOpen={(sid, week) => {
              setOpen(false);
              onOpen(sid, week);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** 完整排課燈號展開卡片 */
export function PlanStatusCard({
  data,
  onOpen,
}: {
  data: PlanStatusData | null;
  onOpen: (studentId: string, week: string) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  if (!data) return null;
  const todo = data.students.filter((s) => s.light !== "green");
  const done = data.students.filter((s) => s.light === "green");
  return (
    <Card className="space-y-2.5 p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
          {data.settling ? "下週" : "本週"}排課狀態
          <span className="ml-1.5 font-mono text-[11.5px] font-normal text-[var(--text-muted)]">
            {md(data.week)} 起
          </span>
        </h2>
        <span className="font-mono text-[12px] tabular-nums">
          <span className="text-[var(--text-primary)]">{done.length} 排好</span>
          {todo.length > 0 && <span className="ml-2 font-semibold text-[var(--accent)]">{todo.length} 待排</span>}
        </span>
      </div>
      {data.settling && (
        <p className="rounded-[12px] border border-[var(--rule)] bg-[var(--bg)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
          本週結算中{todo.length > 0 ? `，下週還有 ${todo.length} 位待排` : "，下週已全數排好"}
        </p>
      )}
      {todo.length > 0 ? (
        <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
          {todo.map((s) => (
            <li key={s.studentId}>
              <button
                type="button"
                onClick={() => onOpen(s.studentId, s.week)}
                className="flex min-h-[44px] w-full items-center gap-2.5 py-2 text-left text-[13px]"
              >
                <span aria-label={LIGHT_NAME[s.light]} className={`h-[6px] w-[6px] shrink-0 rounded-full ${LIGHT_DOT[s.light]}`} />
                <span className="shrink-0 font-medium text-[var(--text-primary)]">{s.name}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--text-muted)]">{detail(s)}</span>
                <span className="shrink-0 font-mono text-[12px] text-[var(--text-secondary)]">去排 →</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-[var(--text-secondary)]">全部學員皆已排好。</p>
      )}
      {done.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="min-h-[44px] text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {showDone ? "收起已排好 ▴" : `查看已排好 ${done.length} 位 ▾`}
          </button>
          {showDone && (
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {done.map((s) => (
                <li key={s.studentId}>
                  <button
                    type="button"
                    onClick={() => onOpen(s.studentId, s.week)}
                    className="rb-touch-btn px-3 text-[12.5px]"
                  >
                    <span className={`h-[6px] w-[6px] rounded-full ${LIGHT_DOT.green}`} />
                    <span>{s.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
        平常檢視本週，週六晚間 8 點起檢視下週。實心白/黑點為已排好；灰點為缺天或空日；橘點為尚未排課。
      </p>
      <FatigueSummary fatigue={data.fatigue} settling={data.settling} />
    </Card>
  );
}
