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

/** 紅燈採用真紅色，與品牌橘明確區隔 */
export const LIGHT_DOT: Record<PlanLight, string> = {
  green: "bg-ok",
  yellow: "bg-warn",
  red: "bg-[#ef4444]",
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
  return parts.join("・");
}

const LEVEL_TONE: Record<FatigueLevel, string> = {
  tired: "text-danger",
  watch: "text-warn",
  ok: "text-ok",
  none: "text-muted",
};

function FatigueSummary({ fatigue, settling }: { fatigue: TeamFatigue; settling: boolean }) {
  const flagged = fatigue.students.filter((s) => s.level === "tired" || s.level === "watch");
  const levels = (["tired", "watch", "ok", "none"] as const).filter((l) => fatigue.counts[l] > 0);
  return (
    <details key={String(settling)} open={settling} className="rounded-lg border border-line bg-bg px-3 py-2">
      <summary className="cursor-pointer select-none text-xs">
        <b className="text-ink">{settling ? "本週" : "上週"}整體疲勞</b>
        <span className="text-muted">（{md(fatigue.week)} 起）</span>
        <span className="mt-0.5 block">
          {levels.map((l) => (
            <span key={l} className={`mr-3 font-bold ${LEVEL_TONE[l]}`}>
              {FATIGUE_LABEL[l]} {fatigue.counts[l]}
            </span>
          ))}
        </span>
      </summary>
      {flagged.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-xs">
          {flagged.map((s) => (
            <li key={s.studentId}>
              <b>{s.name}</b> <span className={`font-bold ${LEVEL_TONE[s.level]}`}>{FATIGUE_LABEL[s.level]}</span>
              <span className="block text-muted">{s.reasons.join("；")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted">沒有人出現疲勞訊號。</p>
      )}
      <p className="mt-2 text-[11px] text-muted">
        每位學員對照自己前 4 週：主項 RPE、總噸位、課後體感、不適回報與恢復數據。1 項訊號為留意，2 項以上為偏累。
      </p>
    </details>
  );
}

/**
 * 頂部精簡排課燈號膠囊（對照 mockup 04-coach-student.html）：
 * 預設收合為單行狀態條，點擊才展開完整排課名單、疲勞摘要與燈號說明，不佔用首屏。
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
  const dotCls = todoCount === 0 ? "bg-ok" : hasRed ? "bg-[#ef4444]" : "bg-warn";

  // RB-16：全部排好時只留一行小字（不佔一整張卡）；有人沒排課才顯示成卡片提醒
  const allSet = todoCount === 0;
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={
          allSet
            ? "flex min-h-7 w-full items-center justify-between gap-2 px-1 text-[11px] transition hover:text-ink"
            : "flex min-h-9 w-full items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-1.5 text-xs transition hover:border-brand/50"
        }
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotCls}`} aria-hidden="true" />
          <span className="font-bold text-ink">
            {data.settling ? "下週" : "本週"}排課燈號
          </span>
          <span className="tabular-nums text-muted">
            {doneCount}/{total} 已排好
            {todoCount > 0 ? `・${todoCount} 位待排` : ""}
          </span>
        </span>
        <span className="shrink-0 font-semibold text-muted">{open ? "收起 ▴" : allSet ? "查看 ▾" : "查看說明 ▾"}</span>
      </button>

      {open && (
        <PlanStatusCard
          data={data}
          onOpen={(sid, week) => {
            setOpen(false);
            onOpen(sid, week);
          }}
        />
      )}
    </div>
  );
}

/** 完整排課燈號展開卡片（可於排課頁直接顯示，或於學員頁由 PlanStatusPill 展開）。 */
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
    <Card className="space-y-2 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-extrabold">
          {data.settling ? "下週" : "本週"}排課狀態
          <span className="ml-1 text-xs font-normal text-muted">（{md(data.week)} 起）</span>
        </h2>
        <span className="text-xs tabular-nums">
          <span className="font-bold text-ok">{done.length} 位排好</span>
          {todo.length > 0 && <span className="ml-2 font-bold text-danger">{todo.length} 位待排</span>}
        </span>
      </div>
      {data.settling && (
        <p className="rounded-lg border border-brand/35 bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand">
          本週結算中{todo.length > 0 ? `，下週還有 ${todo.length} 位待排` : "，下週已全數排好"}
        </p>
      )}
      {todo.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line bg-bg">
          {todo.map((s) => (
            <li key={s.studentId}>
              <button
                type="button"
                onClick={() => onOpen(s.studentId, s.week)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs"
              >
                <span aria-label={LIGHT_NAME[s.light]} className={`h-2 w-2 shrink-0 rounded-full ${LIGHT_DOT[s.light]}`} />
                <span className="shrink-0 font-bold text-ink">{s.name}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{detail(s)}</span>
                <span className="shrink-0 font-bold text-brand">去排 ›</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs font-bold text-ok">全部學員皆已排好 ✓</p>
      )}
      {done.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="text-xs font-semibold text-muted hover:text-ink"
          >
            {showDone ? "▾ 收起已排好" : `▸ 查看已排好 ${done.length} 位`}
          </button>
          {showDone && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {done.map((s) => (
                <li key={s.studentId}>
                  <button
                    type="button"
                    onClick={() => onOpen(s.studentId, s.week)}
                    className="flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 text-xs font-semibold text-ink"
                  >
                    <span className={`h-2 w-2 rounded-full ${LIGHT_DOT.green}`} />
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-muted">
        平常檢視本週，週六晚間 8 點起檢視下週。綠燈為天數齊全且每天皆有動作；黃燈為缺天或空日；紅燈為尚未排課。
      </p>
      <FatigueSummary fatigue={data.fatigue} settling={data.settling} />
    </Card>
  );
}
