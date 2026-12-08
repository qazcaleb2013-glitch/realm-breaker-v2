"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { sendOrQueue } from "@/lib/outbox";
import { api, ApiError, useRemote } from "@/lib/client";
import { addDays, todayTaipei } from "@/lib/dates";
import { ReadinessLightCard } from "@/components/readiness-light";
import { BODY_CONTROL_KEYS, READINESS_FIELDS, SUBJECTIVE_FIELDS } from "@/lib/readiness";
import type { Readiness as ReadinessRow } from "@/lib/types";

type NumKey = keyof typeof READINESS_FIELDS;
const START: Record<NumKey, number> = { sleepHours: 7, hrv: 60, restingHr: 60, gripKg: 40, steps: 6000, bodyweightKg: 70, waistCm: 80, proteinG: 120, carbsG: 250 };
const FACES = { soreness: ["😌", "🙂", "😐", "😣", "😫"], stress: ["😌", "🙂", "😐", "😟", "😰"], mood: ["😞", "😕", "😐", "🙂", "😄"] } as const;

/** 數字欄位：−／＋ 按鈕（空白時從上次的值開始），一手就能調。 */
function Stepper({ k, value, last, onChange }: { k: NumKey; value: string; last: number | null; onChange: (v: string) => void }) {
  const f = READINESS_FIELDS[k];
  const step = k === "steps" ? 500 : k === "proteinG" || k === "carbsG" ? 10 : f.step < 1 ? (k === "sleepHours" ? 0.5 : 0.1) : 1;
  const bump = (d: number) => {
    // 空白時第一下先跳到上次的值（沒有上次就用常見值），不會從 0 開始按
    if (value === "") return onChange(String(last ?? START[k]));
    const base = Number(value);
    const n = Math.min(f.max, Math.max(f.min, Math.round((base + d * step) * 100) / 100));
    onChange(String(n));
  };
  return (
    <Field label={f.label}>
      <div className="flex items-stretch gap-1">
        <button type="button" className="w-9 shrink-0 rounded-lg border border-line bg-card text-lg" aria-label={`${f.label} 減少`} onClick={() => bump(-1)}>−</button>
        <input className={`${inputCls} min-w-0 text-center`} inputMode="decimal" placeholder={last !== null ? `上次 ${last}` : f.hint} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="w-9 shrink-0 rounded-lg border border-line bg-card text-lg" aria-label={`${f.label} 增加`} onClick={() => bump(1)}>＋</button>
      </div>
    </Field>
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
  const val = (k: string) => (k in form ? form[k] : existing ? (existing[k as keyof ReadinessRow] ?? "")?.toString() ?? "" : "");
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setMsg(""); setError("");
    const body: Record<string, string> = {};
    for (const k of [...Object.keys(READINESS_FIELDS), ...Object.keys(SUBJECTIVE_FIELDS)]) body[k] = val(k);
    try {
      const r = await sendOrQueue({ key: `readiness:${date}`, method: "POST", url: "/api/student/readiness", body: { ...body, date } });
      setForm({}); setMsg(r.queued ? "已存在手機，連上網路後自動上傳" : "已儲存"); reload(); onSaved?.();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗，請再按一次"); }
  }
  function pick(d: string) { setDate(d); setForm({}); setMsg(""); setError(""); }
  const dayLabel = (d: string) => (d === today ? "今天" : d === addDays(today, -1) ? "昨天" : d.slice(5).replace("-", "/"));

  const last = [...rows].filter((r) => r.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastOf = (k: NumKey) => (last?.[k] ?? null) as number | null;
  function copyLast() {
    if (!last) return;
    setForm((f) => {
      const n = { ...f };
      for (const k of Object.keys(READINESS_FIELDS) as NumKey[]) if (!val(k) && lastOf(k) !== null) n[k] = String(lastOf(k));
      return n;
    });
  }

  const recentRows = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  return (
    <Card>
      <h2 className="font-bold">{date === today ? "今天" : dayLabel(date)}的狀態</h2>
      <p className="text-xs text-muted">客觀數據為主，全部選填。只做紀錄，不會自動改重量。填錯或漏填都可以選日期補上、修改（近 14 天）。</p>
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label="選擇日期">
        {Array.from({ length: 7 }, (_, i) => addDays(today, -i)).map((d) => {
          const has = rows.some((r) => r.date === d);
          return (
            <button key={d} type="button" role="radio" aria-checked={d === date} onClick={() => pick(d)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm ${d === date ? "border-brand bg-brand-soft font-bold" : "border-line bg-card text-muted"}`}>
              {dayLabel(d)}<span className={`ml-1 text-[10px] ${has ? "text-ok" : "text-warn"}`}>{has ? "✓" : "未填"}</span>
            </button>
          );
        })}
      </div>
      {existing && date === today && <div className="mt-3"><ReadinessLightCard version={existing.id + JSON.stringify(existing).length} /></div>}
      {last && (
        <button type="button" className="mt-2 text-xs text-brand underline" onClick={copyLast}>空白的數字沿用上次（{last.date.slice(5).replace("-", "/")}）</button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(Object.keys(READINESS_FIELDS) as NumKey[]).filter((k) => !(BODY_CONTROL_KEYS as readonly string[]).includes(k)).map((k) => (
          <Stepper key={k} k={k} value={val(k)} last={lastOf(k)} onChange={(v) => set(k, v)} />
        ))}
      </div>
      <p className="mt-4 text-sm font-medium">體重控制</p>
      <p className="text-xs text-muted">體重與腰圍晨起空腹量；蛋白質、碳水填今天吃了多少克（睡前或隔天早上補填都可以）。</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {BODY_CONTROL_KEYS.map((k) => (
          <Stepper key={k} k={k} value={val(k)} last={lastOf(k)} onChange={(v) => set(k, v)} />
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">感覺（點一下選，再點一下取消）</p>
      <div className="mt-2 space-y-2">
        {(Object.keys(SUBJECTIVE_FIELDS) as (keyof typeof SUBJECTIVE_FIELDS)[]).map((k) => (
          <div key={k} className="flex items-center gap-2">
            <span className="w-10 text-sm">{SUBJECTIVE_FIELDS[k].label}</span>
            <div className="flex flex-1 justify-between gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`${SUBJECTIVE_FIELDS[k].label} ${n}`} onClick={() => set(k, val(k) === String(n) ? "" : String(n))}
                  className={`flex-1 rounded-lg border py-1.5 text-xl ${val(k) === String(n) ? "border-brand bg-brand-soft" : "border-line bg-card opacity-60"}`}>
                  {FACES[k][n - 1]}
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="text-[11px] text-muted">痠痛、壓力：左邊輕、右邊重；心情：左邊低落、右邊很好。</p>
      </div>
      <div className="mt-3 flex items-center gap-3"><Btn onClick={save}>{existing ? `更新${dayLabel(date)}` : "儲存"}</Btn><span className="text-sm text-muted">{msg}</span></div>
      <ErrorList message={error} />
      {recentRows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-1 text-[11px] text-muted">點一列就能修改那天</p>
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th>日期</th><th>睡眠</th><th>HRV</th><th>靜態HR</th><th>握力</th><th>步數</th><th>體重</th><th>腰圍</th><th>蛋白</th><th>碳水</th><th>痠痛</th><th>壓力</th><th>心情</th></tr></thead>
            <tbody>
              {recentRows.map((r) => (
                <tr key={r.id} onClick={() => pick(r.date)} className={`cursor-pointer border-t border-line ${r.date === date ? "bg-brand-soft/40" : ""}`}>
                  <td className="py-1">{r.date.slice(5)}</td><td>{r.sleepHours ?? "－"}</td><td>{r.hrv ?? "－"}</td><td>{r.restingHr ?? "－"}</td>
                  <td>{r.gripKg ?? "－"}</td><td>{r.steps?.toLocaleString() ?? "－"}</td><td>{r.bodyweightKg ?? "－"}</td><td>{r.waistCm ?? "－"}</td><td>{r.proteinG ?? "－"}</td><td>{r.carbsG ?? "－"}</td><td>{r.soreness ?? "－"}</td><td>{r.stress ?? "－"}</td><td>{r.mood ?? "－"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

