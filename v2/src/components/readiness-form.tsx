"use client";

import Link from "next/link";
import { useState } from "react";
import { Btn, Card, ErrorList } from "@/components/shell";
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

/** 1 至 5 分量表端點說明與語意方向（lowerGood = true 代表分數低狀態佳，false 代表分數高狀態佳） */
const SUBJ_META: Record<SubjKey, { title: string; legend: string; lowerGood: boolean }> = {
  soreness: { title: "肌肉痠痛", legend: "1 無感 / 5 非常痠", lowerGood: true },
  stress: { title: "生活壓力", legend: "1 輕鬆 / 5 高壓", lowerGood: true },
  mood: { title: "整體心情", legend: "1 低落 / 5 很好", lowerGood: false },
  bodyFeel: { title: "今日訓練體感", legend: "1 疲倦 / 5 絕佳", lowerGood: false },
};

function scaleActiveCls(n: number, lowerGood: boolean): string {
  if (lowerGood) {
    if (n <= 2) return "border-ok/45 bg-ok/15 text-ok";
    if (n === 3) return "border-warn/45 bg-warn/15 text-warn";
    return "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger";
  }
  if (n >= 4) return "border-ok/45 bg-ok/15 text-ok";
  if (n === 3) return "border-warn/45 bg-warn/15 text-warn";
  return "border-[#ef4444]/45 bg-[#ef4444]/15 text-danger";
}

/** 精簡步進輸入卡（對照 mockup 02-student-checkin.html）：− [數值] ＋ 一手可調。 */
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
    <div className={`rounded-xl border bg-bg px-2.5 py-2 ${error ? "border-[#ef4444]" : "border-line"}`}>
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <span className="font-bold text-ink">{label ?? f.label}</span>
        {last !== null && <span className="tabular-nums text-muted">上次 {last}</span>}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-1.5">
        <button
          type="button"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-sub text-lg font-bold text-ink"
          aria-label={`${f.label} 減少`}
          onClick={() => bump(-1)}
        >
          −
        </button>
        <input
          aria-label={f.label}
          aria-invalid={!!error}
          className="min-w-0 flex-1 bg-transparent text-center text-xl font-extrabold tabular-nums text-ink outline-none placeholder:text-xs placeholder:font-normal placeholder:text-muted"
          inputMode="decimal"
          placeholder={last !== null ? String(last) : "未記錄"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-sub text-lg font-bold text-ink"
          aria-label={`${f.label} 增加`}
          onClick={() => bump(1)}
        >
          ＋
        </button>
      </div>
      {error && (
        <p className="mt-1 text-center text-[11px] font-medium text-danger" role="alert">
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
        // 體感代表當天當下的整體感受，不沿用前次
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
    <div className="space-y-3">
      {/* 日期切換列（RB-16：「沿用上次」移到基礎數據標題旁，日期列可以完整橫捲，不再被蓋住） */}
      <div className="flex items-center gap-2">
        <div
          className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto"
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
                className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
                  on
                    ? "border-brand/55 bg-sub text-ink"
                    : "border-line bg-card text-muted"
                }`}
              >
                <span>{dayLabel(d)}</span>
                {has && <span className="text-ok" aria-label="已記錄">✓</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 卡片 1：基礎數據（全部選填） */}
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold">基礎數據</h2>
            <p className="text-[11px] text-muted">皆為選填，只作紀錄不改重量</p>
          </div>
          {last && (
            <button
              type="button"
              onClick={copyLast}
              className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs font-bold text-ink hover:border-brand/50 hover:text-brand"
            >
              沿用上次
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <MetricStepper
            k="sleepHours"
            label="睡眠 (小時)"
            value={val("sleepHours")}
            last={lastOf("sleepHours")}
            error={fieldError("sleepHours")}
            onChange={(v) => set("sleepHours", v)}
          />
          <MetricStepper
            k="bodyweightKg"
            label="空腹體重 (kg)"
            value={val("bodyweightKg")}
            last={lastOf("bodyweightKg")}
            error={fieldError("bodyweightKg")}
            onChange={(v) => set("bodyweightKg", v)}
          />
        </div>
      </Card>

      {/* 卡片 2：主觀 1 至 5 分數字量表（清楚標明兩端定義，取代方向混淆的 Emoji） */}
      <Card className="space-y-2.5 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-extrabold">主觀體感</h2>
          <span className="text-[11px] text-muted">點一下選取，再點取消</span>
        </div>
        {(Object.keys(SUBJECTIVE_FIELDS) as SubjKey[]).map((k) => {
          const meta = SUBJ_META[k];
          const cur = val(k);
          return (
            <div key={k} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-bold text-ink">{meta.title}</span>
                <span className="text-[11px] text-muted">{meta.legend}</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={meta.title}>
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
                      className={`h-9 rounded-lg border text-sm font-extrabold tabular-nums transition ${
                        selected
                          ? scaleActiveCls(n, meta.lowerGood)
                          : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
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
      </Card>

      {/* 卡片 3：進階指標與飲食（預設收合並顯示摘要預覽） */}
      <div className="surface rounded-xl border border-line p-3">
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="text-xs font-extrabold text-ink">進階指標與飲食</span>
          <span className="text-xs font-semibold text-muted">
            {moreOpen ? "收起 ▴" : "展開編輯 ▾"}
          </span>
        </button>

        {!moreOpen && (
          <div className="mt-2 flex flex-wrap gap-1.5 tabular-nums">
            {previewChips.map((chip) => (
              <span
                key={chip.label}
                className="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] text-muted"
              >
                {chip.label} <b className={chip.val === "未記錄" ? "font-semibold text-muted" : "text-ink"}>{chip.val}</b>
              </span>
            ))}
          </div>
        )}

        {moreOpen && (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            <div className="grid grid-cols-2 gap-2">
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
            </div>
            <div>
              <p className="text-xs font-bold text-ink">體重控制與飲食</p>
              <p className="mt-0.5 text-[11px] text-muted">
                腰圍晨起空腹量；蛋白質與碳水填當日克數，睡前或隔天早上補填皆可。
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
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
      </div>

      {/* 主操作列：一屏可見 */}
      <div className="flex gap-2">
        <Link
          href="/student"
          className="flex min-h-12 w-28 shrink-0 items-center justify-center rounded-xl border border-line bg-sub text-sm font-bold text-ink"
        >
          回課表
        </Link>
        <Btn onClick={save} className="min-h-12 flex-1 text-base font-extrabold">
          {existing ? `更新${dayLabel(date)}狀態` : `儲存${dayLabel(date)}狀態`}
        </Btn>
      </div>

      {msg && (
        <p className="text-center text-xs font-bold text-ok" role="status">
          ✓ {msg}
        </p>
      )}
      <ErrorList message={error} />

      {/* 近 7 天紀錄（預設收合，點開可快速回填修改任一天） */}
      {recentRows.length > 0 && (
        <div className="surface rounded-xl border border-line px-3 py-2.5">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            className="flex w-full items-center justify-between text-left text-xs font-bold text-muted"
          >
            <span>近 {recentRows.length} 天狀態紀錄（點一列可修改）</span>
            <span>{historyOpen ? "收起 ▴" : "展開 ▾"}</span>
          </button>
          {historyOpen && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead className="text-left text-muted">
                  <tr>
                    <th className="py-1 pr-2">日期</th>
                    <th className="py-1 pr-2">睡眠</th>
                    <th className="py-1 pr-2">體重</th>
                    <th className="py-1 pr-2">HRV</th>
                    <th className="py-1 pr-2">痠痛</th>
                    <th className="py-1 pr-2">壓力</th>
                    <th className="py-1 pr-2">心情</th>
                    <th className="py-1">體感</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => pick(r.date)}
                      className={`cursor-pointer border-t border-line ${r.date === date ? "bg-brand-soft/40 font-bold" : ""}`}
                    >
                      <td className="py-1.5 pr-2">{r.date.slice(5)}</td>
                      <td className="py-1.5 pr-2">{r.sleepHours ?? "無"}</td>
                      <td className="py-1.5 pr-2">{r.bodyweightKg ?? "無"}</td>
                      <td className="py-1.5 pr-2">{r.hrv ?? "無"}</td>
                      <td className="py-1.5 pr-2">{r.soreness ?? "無"}</td>
                      <td className="py-1.5 pr-2">{r.stress ?? "無"}</td>
                      <td className="py-1.5 pr-2">{r.mood ?? "無"}</td>
                      <td className="py-1.5">{r.bodyFeel ?? "無"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
