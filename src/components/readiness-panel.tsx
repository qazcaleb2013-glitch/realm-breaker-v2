"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { READINESS_ELEMENTS, formatKg } from "@/lib/labels";
import type { TodayPayload } from "@/lib/session-view";
import { metricError, type ReadinessMetricKey } from "@/lib/validate";

type Body = Record<ReadinessMetricKey, number> & { note: string };

function summaryLine(readiness: NonNullable<TodayPayload["readiness"]>): string {
  return `HRV ${formatKg(readiness.hrvMs)} · 睡眠 ${formatKg(readiness.sleepHours)}h · 體重 ${formatKg(readiness.bodyweightKg)} kg`;
}

/** 一行摘要。沒填顯示「填晨間」，點了才展開，不擋課表。 */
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
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<ReadinessMetricKey, string>>(() => {
    const init = {} as Record<ReadinessMetricKey, string>;
    for (const item of READINESS_ELEMENTS) {
      init[item.key] = readiness ? String(readiness[item.key]) : "";
    }
    return init;
  });
  const [note, setNote] = useState(readiness?.note ?? "");
  const [error, setError] = useState<string | null>(null);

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
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "儲存失敗");
    }
  }

  return (
    <section className="glass-card px-4 py-3" aria-label="晨間監測">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[15px]">
          {readiness ? (
            <span className="rb-num">{summaryLine(readiness)}</span>
          ) : (
            <span className="text-muted-foreground">晨間還沒填</span>
          )}
        </p>
        <button
          type="button"
          className="shrink-0 text-[12px] font-medium text-brand"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "收起" : readiness ? "修改" : "填晨間"}
        </button>
      </div>

      {open ? (
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            {READINESS_ELEMENTS.map((item) => (
              <label key={item.key} className="grid gap-1 rounded-xl bg-[#1c1c20] px-3 py-2">
                <span className="text-[12px] text-muted-foreground">{item.label}</span>
                <span className="flex items-baseline gap-1">
                  <input
                    inputMode="decimal"
                    type="number"
                    step={item.step}
                    value={values[item.key]}
                    placeholder="—"
                    onChange={(event) =>
                      setValues((current) => ({ ...current, [item.key]: event.target.value }))
                    }
                    className="rb-num w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-white/25 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    aria-label={`${item.label}（${item.unit}）`}
                  />
                </span>
                <span className="text-[12px] text-muted-foreground">{item.unit}</span>
              </label>
            ))}
          </div>
          <p className="text-[12px] text-muted-foreground">體重基準 {formatKg(baselineKg)} kg</p>
          <label className="grid gap-1.5">
            <span className="text-[12px] text-muted-foreground">備註（選填）</span>
            <Textarea
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
              placeholder="選填"
              className="rounded-xl text-[15px]"
            />
          </label>
          {error ? (
            <p className="text-[15px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="button" className="h-11 w-full rounded-xl bg-brand text-[15px] text-black hover:bg-brand/90" disabled={busy} onClick={submit}>
            {readiness ? "更新晨間" : "儲存晨間"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
