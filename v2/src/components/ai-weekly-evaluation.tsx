"use client";

import { useState } from "react";
import { SafeMarkdown } from "@/components/safe-markdown";
import { api, ApiError } from "@/lib/client";
import type { StudentWeeklyEvaluationRecord } from "@/lib/types";

export interface PlanAiEvalWeekGroup {
  week: string;
  label: string;
  evaluations: StudentWeeklyEvaluationRecord[];
  evalWebhookSentAt: string | null;
}

export interface PlanAiEvaluationsBundle {
  weeks: PlanAiEvalWeekGroup[];
  evalWebhookConfigured: boolean;
}

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
};

/**
 * 排課頁內嵌「AI 週評估」可收合閱讀器（RB-16 混合方向）：
 * - 優先顯示目前所選週次或該學員最新一週的 AI 週評估；
 * - 若學員有多週評估紀錄，支援於區塊內切換週次；
 * - 完整支援 Markdown 數據比較表（390px 手機可橫向捲動且不造成頁面溢出）；
 * - 內建「請 AI 重新評估」操作按鈕（複用既有 POST /api/coach/student-weekly-report/evaluate）。
 */
export function PlanAiEvaluationPanel({
  studentId,
  currentWeek,
  bundle,
  onRefresh,
}: {
  studentId: string;
  currentWeek: string;
  bundle?: PlanAiEvaluationsBundle | null;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pickedWeek, setPickedWeek] = useState<string>("");
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  if (!bundle) return null;

  const weekGroups = bundle.weeks;
  const matchingCurrent = weekGroups.find((g) => g.week === currentWeek) ?? null;
  const latestGroup = weekGroups[0] ?? null;

  const activeGroup =
    (pickedWeek ? weekGroups.find((g) => g.week === pickedWeek) : null) ??
    matchingCurrent ??
    latestGroup;

  const activeWeek = activeGroup?.week ?? currentWeek;
  const evaluations = activeGroup?.evaluations ?? [];
  const evalWebhookSentAt = activeGroup?.evalWebhookSentAt ?? null;
  const latestUpdatedAt = evaluations.reduce<string | null>(
    (acc, ev) => (!acc || ev.updatedAt > acc ? ev.updatedAt : acc),
    null,
  );
  const waitingFirst = evaluations.length === 0 && Boolean(evalWebhookSentAt);
  const waitingReEval =
    evaluations.length > 0 &&
    Boolean(evalWebhookSentAt && latestUpdatedAt && evalWebhookSentAt > latestUpdatedAt);

  const isLatest = Boolean(activeGroup && latestGroup && activeGroup.week === latestGroup.week);
  const isCurrentWeek = Boolean(activeGroup && activeGroup.week === currentWeek);

  async function triggerReEval() {
    if (!studentId || !activeWeek || requesting) return;
    setRequesting(true);
    setError("");
    setNotice("");
    try {
      await api<{ ok: boolean; evalWebhookSentAt: string }>(
        "/api/coach/student-weekly-report/evaluate",
        {
          method: "POST",
          body: {
            studentId,
            week: activeWeek,
          },
        },
      );
      setNotice("已送出 AI 評估請求，完成後將自動更新於此處。");
      onRefresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "送出 AI 評估請求失敗");
    } finally {
      setRequesting(false);
    }
  }

  return (
    <section
      aria-label="AI 週評估"
      className="border-b border-[var(--rule)] py-3"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                evaluations.length > 0 ? "bg-[var(--accent)]" : "bg-[var(--status-watch)]"
              }`}
              aria-hidden="true"
            />
            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
              AI 週評估
            </span>
            {activeGroup && (
              <span className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                {isCurrentWeek ? "本週" : isLatest ? "最新" : "歷史"}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate pl-[14px] font-mono text-[12px] text-[var(--text-muted)]">
            {activeGroup
              ? `${activeGroup.label}${latestUpdatedAt ? ` · ${fmtTime(latestUpdatedAt)} 更新` : ""}`
              : waitingFirst
                ? "等待 AI 完成評估中"
                : "尚無 AI 週評估紀錄"}
          </p>
        </div>

        <span className="inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]">
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-[var(--rule)] pt-3">
          {/* 週次選擇與重新評估操作列 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {weekGroups.length > 1 ? (
              <select
                aria-label="切換 AI 週評估週次"
                value={activeGroup?.week ?? ""}
                onChange={(e) => {
                  setPickedWeek(e.target.value);
                  setNotice("");
                  setError("");
                }}
                className="min-h-[44px] max-w-full rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] px-3 font-mono text-[12px] font-medium text-[var(--text-primary)] outline-none"
              >
                {weekGroups.map((g, idx) => (
                  <option key={g.week} value={g.week}>
                    {g.label}
                    {idx === 0 ? "（最新）" : ""}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-mono text-[12px] text-[var(--text-muted)]">
                {activeGroup ? activeGroup.label : "尚未產生評估"}
              </span>
            )}

            <div className="flex items-center gap-2">
              {(waitingFirst || waitingReEval) && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="rb-touch-btn px-3 text-[12.5px] font-medium"
                >
                  重新整理
                </button>
              )}
              <button
                type="button"
                onClick={() => void triggerReEval()}
                disabled={requesting || !bundle.evalWebhookConfigured}
                title={
                  bundle.evalWebhookConfigured
                    ? "送出本週數據請 AI 重新撰寫週評估"
                    : "尚未設定 AI 評估 Webhook 環境變數"
                }
                className="rb-touch-btn px-3.5 text-[12.5px] font-medium text-[var(--text-primary)] disabled:opacity-60"
              >
                {requesting ? "送出中…" : "請 AI 重新評估"}
              </button>
            </div>
          </div>

          {notice && (
            <p
              role="status"
              className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-control)] px-3 py-2 text-[12.5px] text-[var(--text-primary)]"
            >
              {notice}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-[12.5px] text-[var(--accent)]"
            >
              {error}
            </p>
          )}

          {waitingFirst ? (
            <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] p-3 text-[12.5px]">
              <span className="mt-1.5 h-[6px] w-[6px] shrink-0 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">等待 AI 評估</p>
                <p className="mt-0.5 text-[var(--text-muted)]">
                  已於 {fmtTime(evalWebhookSentAt!)} 送出評估通知，AI 完成分析後會自動顯示於此處。
                </p>
              </div>
            </div>
          ) : evaluations.length > 0 ? (
            <div className="space-y-4">
              {waitingReEval && evalWebhookSentAt && (
                <div className="flex items-center gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-control)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
                  <span className="h-[6px] w-[6px] shrink-0 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  <span>等待 AI 重新評估（已於 {fmtTime(evalWebhookSentAt)} 送出請求），以下為目前存檔內容：</span>
                </div>
              )}
              {evaluations.map((ev) => (
                <article key={ev.id} className="min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1 text-[12px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {ev.event === "cycle_complete" ? "週期完成總評估" : "本週訓練評估"}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {ev.model} · {fmtTime(ev.updatedAt)}
                    </span>
                  </div>
                  <SafeMarkdown markdown={ev.markdown} />
                </article>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px] leading-relaxed text-[var(--text-muted)]">
              {bundle.evalWebhookConfigured
                ? "這位學員目前尚無 AI 週評估紀錄。學員首次完成當週課表時會自動產生，也可點上方「請 AI 重新評估」立即觸發。"
                : "目前尚無 AI 週評估紀錄。尚未設定 AI 評估 Webhook 環境變數，設定後即可手動觸發重新評估。"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
