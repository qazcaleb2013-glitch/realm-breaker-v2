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

/** 學生畫面不顯示規則代號；說明裡的（R-…）一併拿掉。 */
function explanationForStudent(text: string): string {
  return text.replace(/（(?:R-[A-Z0-9.+-]+)(?:、R-[A-Z0-9.+-]+)*）/g, "");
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
          <p className="text-base font-semibold">{headline(item)}</p>
          {item.suggestedLoadKg != null && item.scope === "next_session" ? (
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
      <div className="mt-2 flex flex-wrap gap-1.5">
        {item.ruleIds.map((ruleId) => (
          <span
            key={ruleId}
            className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-xs text-muted-foreground"
          >
            {mode === "coach" ? (
              <span className="mr-1 font-mono text-foreground">{ruleId}</span>
            ) : null}
            {RULE_LABEL[ruleId]}
          </span>
        ))}
      </div>
      <p className="mt-2 text-sm leading-6">
        {mode === "student" ? explanationForStudent(item.explanation) : item.explanation}
      </p>
      {basis(item) ? (
        <p className="mt-1 text-xs text-muted-foreground">{basis(item)}</p>
      ) : null}
      {rejected && item.coachNotifiedAt ? (
        <p className="mt-2 text-xs text-muted-foreground">
          已拒絕這次調整，並於 {formatTaipeiDateTime(item.coachNotifiedAt)}{" "}
          通知教練（站內。Email 與 LINE 尚未接上）。你仍可照實際重量繼續記錄。
        </p>
      ) : null}
      {acceptedEarlyStop && item.ruleId === "R-SD-STOP" ? (
        <p className="mt-2 text-xs">已採用提前停組。下一堂會把這次視為完成訓練。</p>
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
                <p className="w-full text-sm">
                  原則上會採用系統調整。若仍不採用，會標成已拒絕並通知教練。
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
