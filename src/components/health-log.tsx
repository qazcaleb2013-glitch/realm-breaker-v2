"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { READINESS_ELEMENTS } from "@/lib/labels";

function md(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}`;
}

const HEALTH_FIELDS = [
  { key: "steps", label: "步數", unit: "步", placeholder: "例如 8000", step: "1" },
  ...READINESS_ELEMENTS,
] as const;
type HealthKey = (typeof HEALTH_FIELDS)[number]["key"];
type HealthEntry = { date: string; note: string } & Record<HealthKey, number | null>;

function todayTaipei() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

export function HealthLog() {
  const [entries, setEntries] = useState<HealthEntry[]>([]);
  const [today, setToday] = useState("");
  const [date, setDate] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fill = useCallback((list: HealthEntry[], d: string) => {
    const e = list.find((x) => x.date === d);
    setForm(Object.fromEntries(HEALTH_FIELDS.map((f) => [f.key, e?.[f.key]?.toString() ?? ""])));
  }, []);

  useEffect(() => {
    const day = todayTaipei();
    setToday(day);
    setDate(day);
    api<{ entries: HealthEntry[] }>("/api/student/health")
      .then((r) => {
        setEntries(r.entries);
        fill(r.entries, day);
      })
      .catch(() => setMsg("讀取健康紀錄失敗"));
  }, [fill]);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const r = await api<{ entries: HealthEntry[] }>("/api/student/health", {
        method: "PUT",
        body: JSON.stringify({ date, ...form }),
      });
      setEntries(r.entries);
      setMsg("已儲存");
    } catch (caught) {
      setMsg(caught instanceof Error ? caught.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">日期</span>
        <input
          type="date"
          value={date}
          max={today || undefined}
          onChange={(e) => {
            setDate(e.target.value);
            fill(entries, e.target.value);
            setMsg(null);
          }}
          className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-sm ring-1 ring-white/15"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        {HEALTH_FIELDS.map((f) => (
          <label key={f.key} className="rounded-xl bg-white/[0.05] px-3 py-2">
            <span className="block text-[11px] text-muted-foreground">
              {f.label} <span className="opacity-70">{f.unit}</span>
            </span>
            <input
              inputMode="decimal"
              placeholder={f.placeholder}
              value={form[f.key] ?? ""}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              className="w-full bg-transparent text-base font-semibold tabular-nums outline-none"
            />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="flex-1 rounded-xl bg-white py-2.5 text-sm font-semibold text-black active:opacity-80 disabled:opacity-50"
        >
          {saving ? "儲存中…" : "儲存這天"}
        </button>
        {/* TODO: 原生殼（iOS Capacitor Health／HealthKit、Android Health Connect）上線後啟用；網頁無法直接讀取 HealthKit。 */}
        <button
          type="button"
          disabled
          title="iOS／Android App 版本推出後支援"
          className="rounded-xl bg-white/[0.05] px-3 py-2.5 text-sm text-muted-foreground"
        >
          同步健康（即將推出）
        </button>
      </div>
      {msg ? <p className={`text-xs ${msg === "已儲存" ? "text-success" : "text-destructive"}`}>{msg}</p> : null}
      <p className="text-[11px] leading-5 text-muted-foreground">
        可只填部分項目。Apple 健康／Google Health Connect 同步需 iOS／Android App，之後推出。
      </p>
      {entries.length ? (
        <ul className="grid gap-1 text-xs tabular-nums">
          {entries.slice(0, 7).map((e) => (
            <li key={e.date} className="flex justify-between gap-2 border-t border-white/10 pt-1">
              <button type="button" className="text-brand" onClick={() => { setDate(e.date); fill(entries, e.date); }}>
                {md(e.date)}
              </button>
              <span className="truncate text-muted-foreground">
                {[
                  e.steps != null ? `${e.steps} 步` : null,
                  e.sleepHours != null ? `睡 ${e.sleepHours}h` : null,
                  e.hrvMs != null ? `HRV ${e.hrvMs}` : null,
                  e.bodyweightKg != null ? `${e.bodyweightKg}kg` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
