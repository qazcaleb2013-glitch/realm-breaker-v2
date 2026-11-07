"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  RULE_LABEL,
  STATUS_LABEL,
  formatKg,
  formatTaipeiDateTime,
} from "@/lib/labels";
import type { AdjustmentView } from "@/lib/session-view";

/** 學生只看重量或要做的動作，不看百分比規則說明。 */
function studentHeadline(item: AdjustmentView): string | null {
  if (item.ruleId === "R-SD-STOP" || (item.ruleId === "R-3MRS" && item.stopRemainingSets)) {
    return "建議停止剩餘組數";
  }
  if (item.ruleId === "R-ACC-RANGE") return `可再加 ${item.extraSetsAllowed} 組`;
  if (item.scope === "next_session" && item.suggestedLoadKg != null) {
    return `下一堂 ${formatKg(item.suggestedLoadKg)} kg`;
  }
  if (item.scope === "next_session" && item.loadDeltaPct === 0) return "下一堂維持原重量";
  return null;
}

function headline(item: AdjustmentView): string {
  if (item.ruleId === "R-SD-STOP" || (item.ruleId === "R-3MRS" && item.stopRemainingSets)) {
    return "建議停止剩餘組數";
  }
  if (item.ruleId === "R-ACC-RANGE") return `可再加 ${item.extraSetsAllowed} 組`;
  if (item.ruleId === "R-SD-UNDERSHOOT" && item.suggestedLoadKg != null) {
    return `後續組建議 ${formatKg(item.suggestedLoadKg)} kg`;
  }
  if (item.scope === "next_session") {
    if (item.loadDeltaPct === 0) return "下一堂維持";
    if (item.loadDeltaPct != null) {
      const sign = item.loadDeltaPct > 0 ? "+" : "";
      return `下一堂 ${sign}${item.loadDeltaPct}%`;
    }
  }
  if (item.suggestedLoadKg != null) return `建議 ${formatKg(item.suggestedLoadKg)} kg`;
  return RULE_LABEL[item.ruleId];
}

function basis(item: AdjustmentView): string | null {
  const load = item.inputs.lastLoadKg;
  const rpe = item.inputs.lastRpe;
  const done = item.inputs.completedWorkingSets;
  const planned = item.inputs.defaultSets;
  if (typeof load !== "number" || typeof rpe !== "number") return null;
  if (typeof done !== "number" || typeof planned !== "number") return null;
  return `最後正式組 ${formatKg(load)} kg · RPE ${formatKg(rpe)} · ${done}/${planned} 組`;
}

export function AdjustmentCard({
  item,
  busy,
  mode,
  acceptedEarlyStop,
  onReject,
  onAcceptStop,
  onUndoStop,
  onApprove,
}: {
  item: AdjustmentView;
  busy: boolean;
  mode: "student" | "coach";
  acceptedEarlyStop?: boolean;
  onReject?: (key: string) => Promise<unknown>;
  onAcceptStop?: () => Promise<unknown>;
  onUndoStop?: () => Promise<unknown>;
  onApprove?: (key: string) => Promise<unknown>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rejected = item.status === "rejected_by_student";
  const canReject =
    mode === "student" &&
    !rejected &&
    (item.status === "applied" || item.status === "pending_review");
  const canStop =
    mode === "student" &&
    item.ruleId === "R-SD-STOP" &&
    !rejected &&
    !acceptedEarlyStop;
  const canApprove =
    mode === "coach" &&
    item.scope === "next_session" &&
    item.status === "pending_review";
  const quiet = mode === "student";
  const quietTitle = quiet ? studentHeadline(item) : null;
  const showActions = canReject || canStop || canApprove || (acceptedEarlyStop && item.ruleId === "R-SD-STOP");
  if (quiet && !quietTitle && !showActions && !rejected) return null;

  async function run(task: () => Promise<unknown>) {
    setError(null);
    try {
      await task();
      setConfirming(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "操作失敗");
    }
  }

  return (
    <article
      className={`rounded-2xl border px-4 py-3 transition ${
        rejected
          ? "border-border bg-muted/60"
          : item.scope === "next_session"
            ? "border-accent-foreground/15 bg-accent"
            : "border-primary/15 bg-primary/5"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[15px] font-semibold">{quiet ? (quietTitle ?? "重量已帶入") : headline(item)}</p>
          {!quiet && item.suggestedLoadKg != null && item.scope === "next_session" ? (
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
              {formatKg(item.suggestedLoadKg)}
              <span className="ml-1 text-sm font-medium text-muted-foreground">kg</span>
            </p>
          ) : null}
        </div>
        <span className="rounded-full bg-white/[0.04] px-2 py-0.5 text-xs text-muted-foreground">
          {STATUS_LABEL[item.status]}
        </span>
      </div>
      {quiet ? null : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.ruleIds.map((ruleId) => (
            <span
              key={ruleId}
              className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-xs text-muted-foreground"
            >
              <span className="mr-1 font-mono text-foreground">{ruleId}</span>
              {RULE_LABEL[ruleId]}
            </span>
          ))}
        </div>
      )}
      {quiet ? null : <p className="mt-2 text-[15px] leading-6">{item.explanation}</p>}
      {!quiet && basis(item) ? (
        <p className="mt-1 text-xs text-muted-foreground">{basis(item)}</p>
      ) : null}
      {rejected && item.coachNotifiedAt ? (
        <p className="mt-2 text-[12px] text-muted-foreground">
          {quiet
            ? "已拒絕，已通知教練。"
            : `已拒絕這次調整，並於 ${formatTaipeiDateTime(item.coachNotifiedAt)} 通知教練。`}
        </p>
      ) : null}
      {acceptedEarlyStop && item.ruleId === "R-SD-STOP" ? (
        <p className="mt-2 text-[12px]">已停組。</p>
      ) : null}
      {error ? (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {canReject || canStop || canApprove || (acceptedEarlyStop && item.ruleId === "R-SD-STOP") ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canStop && onAcceptStop ? (
            <Button
              type="button"
              className="h-10"
              disabled={busy}
              onClick={() => run(onAcceptStop)}
            >
              採用並結束此動作
            </Button>
          ) : null}
          {acceptedEarlyStop && item.ruleId === "R-SD-STOP" && onUndoStop ? (
            <Button
              type="button"
              variant="outline"
              className="h-10"
              disabled={busy}
              onClick={() => run(onUndoStop)}
            >
              還是要繼續記錄
            </Button>
          ) : null}
          {canApprove && onApprove ? (
            <Button
              type="button"
              className="h-10"
              disabled={busy}
              onClick={() => run(() => onApprove(item.key))}
            >
              核准下一堂草稿
            </Button>
          ) : null}
          {canReject && onReject ? (
            confirming ? (
              <>
                <p className="w-full text-[12px] text-muted-foreground">
                  {quiet ? "確定拒絕並通知教練？" : "原則上會採用系統調整。若仍不採用，會標成已拒絕並通知教練。"}
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  className="h-10"
                  disabled={busy}
                  onClick={() => run(() => onReject(item.key))}
                >
                  確定拒絕並通知教練
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  取消
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                拒絕並通知教練
              </Button>
            )
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
