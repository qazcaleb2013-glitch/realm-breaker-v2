"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { READINESS_ELEMENTS, formatKg } from "@/lib/labels";
import { readinessSummaryLine } from "@/lib/readiness-summary";
import type { TodayPayload } from "@/lib/session-view";
import { metricError, type ReadinessMetricKey } from "@/lib/validate";

type Body = Record<ReadinessMetricKey, number> & { note: string };

function valuesFrom(readiness: TodayPayload["readiness"]): Record<ReadinessMetricKey, string> {
  const init = {} as Record<ReadinessMetricKey, string>;
  for (const item of READINESS_ELEMENTS) {
    init[item.key] = readiness ? String(readiness[item.key]) : "";
  }
  return init;
}

function signatureOf(readiness: TodayPayload["readiness"]): string {
  return readiness ? JSON.stringify(readiness) : "";
}

/**
 * 今天還沒填：展開精簡表單。已有今日資料（含剛送出）：收成一行，讓訓練當主軸。
 * 點列可以再展開修改，儲存後收回。
 */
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
  const formId = useId();
  const signature = signatureOf(readiness);
  const [seen, setSeen] = useState(signature);
  const [open, setOpen] = useState(() => !readiness);
  const [values, setValues] = useState<Record<ReadinessMetricKey, string>>(() => valuesFrom(readiness));
  const [note, setNote] = useState(readiness?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  if (seen !== signature) {
    setSeen(signature);
    setOpen(!readiness);
    setValues(valuesFrom(readiness));
    setNote(readiness?.note ?? "");
    setError(null);
  }

  const summary = readiness ? readinessSummaryLine(readiness) : "";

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
    <section
      className={`glass-card min-w-0 overflow-hidden transition-[padding] duration-[420ms] ease-[var(--tesla-ease)] motion-reduce:transition-none ${
        open ? "px-4 py-3" : "px-3 py-1.5"
      }`}
      aria-label="晨間監測"
      data-state={open ? "open" : "closed"}
    >
      <button
        type="button"
        className="flex min-h-9 w-full min-w-0 items-center gap-1.5 text-left"
        aria-expanded={open}
        aria-controls={formId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="shrink-0 text-[13px] font-medium tracking-tight">晨間數據</span>
        {readiness ? (
          <>
            <span className="sr-only">已儲存，</span>
            <span className="shrink-0 text-[13px] font-semibold text-brand" aria-hidden>
              ✓
            </span>
          </>
        ) : null}
        <span
          className={`min-w-0 flex-1 truncate text-[13px] ${readiness ? "rb-num text-white/75" : "text-muted-foreground"}`}
          title={summary || undefined}
        >
          {readiness ? summary : "尚未填寫"}
        </span>
        <span className="shrink-0 text-[12px] font-medium text-brand">{open ? "收起" : readiness ? "修改" : "填寫"}</span>
      </button>

      <div
        className="grid transition-[grid-template-rows] duration-[420ms] ease-[var(--tesla-ease)] motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div id={formId} className="min-h-0 overflow-hidden" inert={!open} aria-hidden={!open}>
          <div
            className={`transition-[opacity,transform] duration-[360ms] ease-[var(--tesla-ease)] motion-reduce:transform-none motion-reduce:transition-none ${
              open ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0"
            }`}
          >
            <div className="grid gap-3 pt-3">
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
              <Button
                type="button"
                className="h-11 w-full rounded-xl bg-brand text-[15px] text-black hover:bg-brand/90"
                disabled={busy}
                onClick={submit}
              >
                {readiness ? "更新晨間" : "儲存晨間"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
