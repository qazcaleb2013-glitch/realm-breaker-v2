"use client";

import { useState } from "react";
import { Btn, Card, ErrorList, Field, inputCls } from "@/components/shell";
import { api, ApiError, useRemote } from "@/lib/client";
import { todayTaipei } from "@/lib/dates";
import { BODY_CONTROL_KEYS, READINESS_FIELDS, SUBJECTIVE_FIELDS } from "@/lib/readiness";
import type { Readiness as ReadinessRow } from "@/lib/types";

export function ReadinessForm({ onSaved }: { onSaved?: () => void }) {
  const { data, reload } = useRemote(() => api<{ readiness: ReadinessRow[] }>("/api/student/readiness"), "readiness");
  const rows = data?.readiness ?? [];
  const today = todayTaipei();
  const existing = rows.find((r) => r.date === today);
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
      await api("/api/student/readiness", { body: { ...body, date: today } });
      setForm({}); setMsg("已儲存"); reload(); onSaved?.();
    } catch (e) { setError(e instanceof ApiError ? e.message : "儲存失敗"); }
  }

  const recentRows = [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  return (
    <Card>
      <h2 className="font-bold">今天的狀態</h2>
      <p className="text-xs text-muted">客觀數據為主，全部選填。只做紀錄，不會自動改重量。</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(Object.keys(READINESS_FIELDS) as (keyof typeof READINESS_FIELDS)[]).filter((k) => !(BODY_CONTROL_KEYS as readonly string[]).includes(k)).map((k) => (
          <Field key={k} label={READINESS_FIELDS[k].label}>
            <input className={inputCls} inputMode="decimal" placeholder={READINESS_FIELDS[k].hint} value={val(k)} onChange={(e) => set(k, e.target.value)} />
          </Field>
        ))}
      </div>
      <p className="mt-4 text-sm font-medium">體重控制</p>
      <p className="text-xs text-muted">體重與腰圍晨起空腹量；蛋白質、碳水填今天吃了多少克（睡前或隔天早上補填都可以）。</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {BODY_CONTROL_KEYS.map((k) => (
          <Field key={k} label={READINESS_FIELDS[k].label}>
            <input className={inputCls} inputMode="decimal" placeholder={READINESS_FIELDS[k].hint} value={val(k)} onChange={(e) => set(k, e.target.value)} />
          </Field>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">補充（1–5，可留空）</p>
      <div className="mt-2 grid grid-cols-3 gap-3">
        {(Object.keys(SUBJECTIVE_FIELDS) as (keyof typeof SUBJECTIVE_FIELDS)[]).map((k) => (
          <Field key={k} label={SUBJECTIVE_FIELDS[k].label}>
            <select className={inputCls} value={val(k)} onChange={(e) => set(k, e.target.value)}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3"><Btn onClick={save}>{existing ? "更新今天" : "儲存"}</Btn><span className="text-sm text-muted">{msg}</span></div>
      <ErrorList message={error} />
      {recentRows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-muted"><tr><th>日期</th><th>睡眠</th><th>HRV</th><th>靜態HR</th><th>握力</th><th>步數</th><th>體重</th><th>腰圍</th><th>蛋白</th><th>碳水</th><th>痠痛</th><th>壓力</th><th>心情</th></tr></thead>
            <tbody>
              {recentRows.map((r) => (
                <tr key={r.id} className="border-t border-line">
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

