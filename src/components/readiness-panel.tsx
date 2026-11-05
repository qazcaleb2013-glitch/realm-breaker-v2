"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { READINESS_ELEMENTS, READINESS_NOTE } from "@/lib/labels";
import type { TodayPayload } from "@/lib/session-view";
import { metricError, type ReadinessMetricKey } from "@/lib/validate";

type Body = Record<ReadinessMetricKey, number> & { note: string };

export function ReadinessPanel({
  readiness,
  baselineKg,
  busy,
  onSave,
}: {
  readiness: TodayPayload["readiness"];
  baselineKg: number;
  busy: boolean;
  onSave: (body: Body) => Promise<unknown>;
}) {
  const [values, setValues] = useState<Record<ReadinessMetricKey, string>>(() => {
    const init = {} as Record<ReadinessMetricKey, string>;
    for (const item of READINESS_ELEMENTS) {
      init[item.key] = readiness ? String(readiness[item.key]) : "";
    }
    return init;
  });
  const [note, setNote] = useState(readiness?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const filled = READINESS_ELEMENTS.filter((item) => values[item.key].trim() !== "").length;

  async function submit() {
    setError(null);
    const body = { note } as Body;
    for (const item of READINESS_ELEMENTS) {
      const raw = values[item.key].trim();
      const num = raw === "" ? null : Number(raw);
      const message = metricError(item.key, num !== null && Number.isFinite(num) ? num : null);
      if (message) {
        setError(message);
        return;
      }
      body[item.key] = num as number;
    }
    try {
      await onSave(body);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    }
  }

  return (
    <section className="glass-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.18em] text-brand uppercase">
            Morning check
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">晨間監測</h2>
        </div>
        <span className="rounded-full bg-white/[0.04] px-2.5 py-1 text-xs tabular-nums text-muted-foreground ring-1 ring-white/10">
          {filled}/6
        </span>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{READINESS_NOTE}</p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {READINESS_ELEMENTS.map((item) => (
          <label
            key={item.key}
            className="metric-tile group grid gap-1 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 transition focus-within:bg-white/[0.06] focus-within:ring-brand/60"
          >
            <span className="text-xs text-muted-foreground">{item.label}</span>
            <span className="flex items-baseline gap-1">
              <input
                inputMode="decimal"
                type="number"
                step={item.step}
                value={values[item.key]}
                placeholder={item.placeholder.replace("例如 ", "")}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [item.key]: event.target.value }))
                }
                className="w-full min-w-0 bg-transparent text-2xl font-semibold tabular-nums tracking-tight outline-none placeholder:text-white/25 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                aria-label={`${item.label}（${item.unit}）`}
              />
            </span>
            <span className="text-[11px] text-muted-foreground">{item.unit}</span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">體重基準 {baselineKg} kg</p>

      <label className="mt-4 grid gap-1.5 text-sm">
        <span className="text-xs text-muted-foreground">主觀備註（選填）</span>
        <Textarea
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
          placeholder="例如：昨晚加班、下背略緊"
          className="rounded-2xl"
        />
      </label>
      {error ? (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="button" className="mt-4 h-12 w-full rounded-2xl text-base" disabled={busy} onClick={submit}>
        {readiness ? "更新晨間數據" : "儲存晨間數據"}
      </Button>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">僅紀錄、不限制當日重量</p>
    </section>
  );
}
