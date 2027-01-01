"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorList } from "@/components/shell";
import { sendOrQueue } from "@/lib/outbox";
import { api, ApiError, useRemote } from "@/lib/client";
import { addDays, todayTaipei } from "@/lib/dates";
import { READINESS_FIELDS, SUBJECTIVE_FIELDS } from "@/lib/readiness";
import type { Readiness as ReadinessRow } from "@/lib/types";

type NumKey = keyof typeof READINESS_FIELDS;
type SubjKey = keyof typeof SUBJECTIVE_FIELDS;

const START: Record<NumKey, number> = {
  sleepHours: 7,
  hrv: 60,
  restingHr: 60,
  gripKg: 40,
  steps: 6000,
  bodyweightKg: 70,
  waistCm: 80,
  proteinG: 120,
  carbsG: 250,
};

/** 1 至 5 分量表端點說明 */
const SUBJ_META: Record<SubjKey, { title: string; legend: string }> = {
  soreness: { title: "肌肉痠痛", legend: "1 無感 / 5 非常痠" },
  stress: { title: "生活壓力", legend: "1 輕鬆 / 5 高壓" },
  mood: { title: "整體心情", legend: "1 低落 / 5 很好" },
  bodyFeel: { title: "今日訓練體感", legend: "1 疲倦 / 5 絕佳" },
};

/** 混合方向寬敞觸控步進列：44×44px 以上圓角加減鍵＋清晰大數值，零卡片套卡片。 */
function MetricStepper({
  k,
  label,
  value,
  last,
  error,
  onChange,
}: {
  k: NumKey;
  label?: string;
  value: string;
  last: number | null;
  error?: string;
  onChange: (v: string) => void;
}) {
  const f = READINESS_FIELDS[k];
  const step =
    k === "steps"
      ? 500
      : k === "proteinG" || k === "carbsG"
        ? 10
        : f.step < 1
          ? k === "sleepHours"
            ? 0.5
            : 0.1
          : 1;
  const bump = (d: number) => {
    if (value === "") return onChange(String(last ?? START[k]));
    const base = Number(value);
    const n = Math.min(f.max, Math.max(f.min, Math.round((base + d * step) * 100) / 100));
    onChange(String(n));
  };

  return (
    <div className="py-3">
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-primary)]">{label ?? f.label}</span>
        {last !== null && (
          <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">上次 {last}</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] transition hover:bg-[var(--surface-control-hover)]"
          aria-label={`${f.label} 減少`}
          onClick={() => bump(-1)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M5 12h14" />
          </svg>
        </button>
        <input
          aria-label={f.label}
          aria-invalid={!!error}
          className={`min-w-0 flex-1 bg-transparent py-1 text-center text-[26px] font-normal leading-none tracking-[-0.03em] tabular-nums outline-none placeholder:text-sm placeholder:font-normal placeholder:text-[var(--text-dim)] ${
            error ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
          }`}
          inputMode="decimal"
          placeholder={last !== null ? String(last) : "未記錄"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] transition hover:bg-[var(--surface-control-hover)]"
          aria-label={`${f.label} 增加`}
          onClick={() => bump(1)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      {error && (
        <p className="mt-1.5 text-center text-xs font-medium text-[var(--accent)]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function ReadinessForm({ onSaved }: { onSaved?: () => void }) {
  const { data, reload } = useRemote(() => api<{ readiness: ReadinessRow[] }>("/api/student/readiness"), "readiness");
  const rows = data?.readiness ?? [];
  const today = todayTaipei();
  const [date, setDate] = useState(today);
  const existing = rows.find((r) => r.date === date);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const val = (k: string) =>
    k in form ? form[k] : existing ? (existing[k as keyof ReadinessRow] ?? "")?.toString() ?? "" : "";
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const fieldError = (k: NumKey): string | undefined => {
    const raw = val(k);
    if (raw === "") return undefined;
    const n = Number(raw);
    const f = READINESS_FIELDS[k];
    if (!Number.isFinite(n)) return `${f.label}需要是數字`;
    if (n < f.min || n > f.max) return `${f.label}需在 ${f.min} 至 ${f.max} 之間`;
    return undefined;
  };

  async function save() {
    setMsg("");
    setError("");
    const bad = (Object.keys(READINESS_FIELDS) as NumKey[])
      .map((k) => fieldError(k))
      .filter((e): e is string => !!e);
    if (bad.length) return void setError(bad.join("；"));
    const body: Record<string, string> = {};
    for (const k of [...Object.keys(READINESS_FIELDS), ...Object.keys(SUBJECTIVE_FIELDS)]) body[k] = val(k);
    try {
      const r = await sendOrQueue({
        key: `readiness:${date}`,
        method: "POST",
        url: "/api/student/readiness",
        body: { ...body, date },
      });
      setForm({});
      setMsg(r.queued ? "已存在手機，連上網路後自動上傳" : "已儲存");
      reload();
      onSaved?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "儲存失敗，請再按一次");
    }
  }

  function pick(d: string) {
    setDate(d);
    setForm({});
    setMsg("");
    setError("");
  }

  const dayLabel = (d: string) => (d === today ? "今天" : d === addDays(today, -1) ? "昨天" : d.slice(5).replace("-", "/"));
  const last = [...rows].filter((r) => r.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastOf = (k: NumKey) => (last?.[k] ?? null) as number | null;

  function copyLast() {
    if (!last) return;
    setForm((f) => {
      const n = { ...f };
      for (const k of Object.keys(READINESS_FIELDS) as NumKey[]) {
        if (!val(k) && lastOf(k) !== null) n[k] = String(lastOf(k));
      }
      for (const k of Object.keys(SUBJECTIVE_FIELDS) as SubjKey[]) {
        if (k !== "bodyFeel" && !val(k) && last[k] != null) n[k] = String(last[k]);
      }
      return n;
    });
  }

  const recentRows = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  const previewChips = [
    { label: "HRV", val: val("hrv") ? `${val("hrv")} ms` : "未記錄" },
    { label: "靜態心跳", val: val("restingHr") ? `${val("restingHr")}` : "未記錄" },
    { label: "握力", val: val("gripKg") ? `${val("gripKg")} kg` : "未記錄" },
    { label: "步數", val: val("steps") ? Number(val("steps")).toLocaleString() : "未記錄" },
  ];

  return (
    <div className="space-y-5">
      {/* 日期列：完整橫向捲動不被右側遮蔽 */}
      <div className="border-y border-[var(--rule)] py-3">
        <div
          className="no-scrollbar flex gap-2 overflow-x-auto"
          role="radiogroup"
          aria-label="選擇日期"
        >
          {Array.from({ length: 14 }, (_, i) => addDays(today, -i)).map((d) => {
            const has = rows.some((r) => r.date === d);
            const on = d === date;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(d)}
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[12px] border px-3.5 font-mono text-xs tabular-nums transition ${
                  on
                    ? "border-transparent bg-[var(--rpe-selected-bg)] font-semibold text-[var(--rpe-selected-text)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{dayLabel(d)}</span>
                {has && <span className={on ? "opacity-80" : "text-[var(--text-muted)]"} aria-label="已記錄">✓</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 區段 1：基礎數據（「沿用上次」移至標題右側，不被截斷） */}
      <section className="border-b border-[var(--rule)] pb-3">
        <div className="mb-1 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">基礎數據</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">皆為選填，僅作紀錄參考</p>
          </div>
          {last && (
            <button
              type="button"
              onClick={copyLast}
              className="rb-touch-btn h-10 shrink-0 px-3.5 text-xs font-medium"
            >
              沿用上次
            </button>
          )}
        </div>
        <div className="divide-y divide-[var(--rule)]">
          <MetricStepper
            k="sleepHours"
            label="睡眠（小時）"
            value={val("sleepHours")}
            last={lastOf("sleepHours")}
            error={fieldError("sleepHours")}
            onChange={(v) => set("sleepHours", v)}
          />
          <MetricStepper
            k="bodyweightKg"
            label="空腹體重（kg）"
            value={val("bodyweightKg")}
            last={lastOf("bodyweightKg")}
            error={fieldError("bodyweightKg")}
            onChange={(v) => set("bodyweightKg", v)}
          />
        </div>
      </section>

      {/* 區段 2：主觀體感（1 至 5 分大圓角評分鍵） */}
      <section className="space-y-4 border-b border-[var(--rule)] pb-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">主觀體感</h2>
          <span className="text-xs text-[var(--text-muted)]">再點一次可取消</span>
        </div>
        {(Object.keys(SUBJECTIVE_FIELDS) as SubjKey[]).map((k) => {
          const meta = SUBJ_META[k];
          const cur = val(k);
          return (
            <div key={k} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-primary)]">{meta.title}</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">{meta.legend}</span>
              </div>
              <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={meta.title}>
                {[1, 2, 3, 4, 5].map((n) => {
                  const selected = cur === String(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${meta.title} ${n} 分`}
                      onClick={() => set(k, selected ? "" : String(n))}
                      className={`h-12 rounded-[12px] border font-mono text-sm tabular-nums transition ${
                        selected
                          ? "border-transparent bg-[var(--rpe-selected-bg)] font-bold text-[var(--rpe-selected-text)]"
                          : "border-[var(--border-control)] bg-[var(--surface-control)] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* 區段 3：進階指標與飲食（預設收合） */}
      <section className="border-b border-[var(--rule)] pb-4">
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
        >
          <span className="text-[15px] font-semibold text-[var(--text-primary)]">進階指標與飲食</span>
          <span className="text-xs font-medium text-[var(--text-muted)]">
            {moreOpen ? "收起 ▴" : "展開編輯 ▾"}
          </span>
        </button>

        {!moreOpen && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {previewChips.map((chip) => (
              <span key={chip.label}>
                {chip.label}{" "}
                <span className={chip.val === "未記錄" ? "text-[var(--text-dim)]" : "font-medium text-[var(--text-primary)]"}>
                  {chip.val}
                </span>
              </span>
            ))}
          </div>
        )}

        {moreOpen && (
          <div className="mt-2 divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
            {(["hrv", "restingHr", "gripKg", "steps"] as NumKey[]).map((k) => (
              <MetricStepper
                key={k}
                k={k}
                value={val(k)}
                last={lastOf(k)}
                error={fieldError(k)}
                onChange={(v) => set(k, v)}
              />
            ))}
            <div className="pt-4">
              <p className="rb-kicker">體重控制與飲食</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                腰圍晨起空腹量；蛋白質與碳水填當日克數。
              </p>
              <div className="mt-1 divide-y divide-[var(--rule)]">
                {(["waistCm", "proteinG", "carbsG"] as NumKey[]).map((k) => (
                  <MetricStepper
                    key={k}
                    k={k}
                    value={val(k)}
                    last={lastOf(k)}
                    error={fieldError(k)}
                    onChange={(v) => set(k, v)}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 主動作列 */}
      <div className="flex gap-2.5 pt-1">
        <Link
          href="/student"
          className="rb-touch-btn h-[54px] w-28 shrink-0 rounded-[16px] text-sm font-medium"
        >
          回課表
        </Link>
        <button
          type="button"
          onClick={save}
          className="btn-primary flex h-[54px] flex-1 items-center justify-center rounded-[16px] text-[15.5px] font-semibold"
        >
          {existing ? `更新${dayLabel(date)}狀態` : `儲存${dayLabel(date)}狀態`}
        </button>
      </div>

      {msg && (
        <p className="text-center text-xs font-medium text-[var(--text-primary)]" role="status">
          ✓ {msg}
        </p>
      )}
      <ErrorList message={error} />

      {/* 近 7 天紀錄（預設收合） */}
      {recentRows.length > 0 && (
        <section className="border-t border-[var(--rule)] pt-4">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            className="flex min-h-11 w-full items-center justify-between text-left text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <span>近 {recentRows.length} 天狀態紀錄（點一列可修改）</span>
            <span>{historyOpen ? "收起 ▴" : "展開 ▾"}</span>
          </button>
          {historyOpen && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full font-mono text-xs tabular-nums">
                <thead className="text-left text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="py-1.5 pr-2 font-medium">日期</th>
                    <th className="py-1.5 pr-2 font-medium">睡眠</th>
                    <th className="py-1.5 pr-2 font-medium">體重</th>
                    <th className="py-1.5 pr-2 font-medium">HRV</th>
                    <th className="py-1.5 pr-2 font-medium">痠痛</th>
                    <th className="py-1.5 pr-2 font-medium">壓力</th>
                    <th className="py-1.5 pr-2 font-medium">心情</th>
                    <th className="py-1.5 font-medium">體感</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)]">
                  {recentRows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => pick(r.date)}
                      className={`cursor-pointer ${
                        r.date === date ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <td className="py-2.5 pr-2">{r.date.slice(5)}</td>
                      <td className="py-2.5 pr-2">{r.sleepHours ?? "－"}</td>
                      <td className="py-2.5 pr-2">{r.bodyweightKg ?? "－"}</td>
                      <td className="py-2.5 pr-2">{r.hrv ?? "－"}</td>
                      <td className="py-2.5 pr-2">{r.soreness ?? "－"}</td>
                      <td className="py-2.5 pr-2">{r.stress ?? "－"}</td>
                      <td className="py-2.5 pr-2">{r.mood ?? "－"}</td>
                      <td className="py-2.5">{r.bodyFeel ?? "－"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
