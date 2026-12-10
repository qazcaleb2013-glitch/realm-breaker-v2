"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { Block, Tone } from "@/lib/methodology/types";

/** 把 **粗體** 標記轉成 <strong>（不使用 dangerouslySetInnerHTML）。 */
export function Rich({ text }: { text: string }): ReactNode {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <strong key={i} className="font-bold text-brand">{p}</strong> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

const TONE_TAG: Record<Tone, string> = {
  default: "",
  good: "bg-ok/15 text-ok",
  bad: "bg-warn/15 text-warn",
};
const TONE_LABEL: Record<Tone, string> = { default: "", good: "建議", bad: "避免" };

/** 讀寫 localStorage 的勾選集合；SSR 與首次 render 一律空集合，掛載後才讀取。 */
export function useChecked(key: string) {
  const [set, setSet] = useState<number[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      const v: unknown = raw ? JSON.parse(raw) : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSet(Array.isArray(v) ? v.filter((n): n is number => typeof n === "number") : []);
    } catch { /* 讀不到就當全部未勾 */ }
  }, [key]);
  const save = (next: number[]) => {
    setSet(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* 無痕模式等情況略過 */ }
  };
  return [set, save] as const;
}

function Table({ block }: { block: Extract<Block, { t: "table" }> }) {
  const { columns, rows, colTone, title } = block;
  const tone = (c: number): Tone => colTone?.[c] ?? "default";
  return (
    <div>
      {title && <h3 className="mb-2 text-base font-bold">{title}</h3>}
      {/* 手機：每列一張卡片 */}
      <ul className="space-y-3 sm:hidden">
        {rows.map((r, ri) => (
          <li key={ri} className="surface rounded-xl border border-line p-4">
            <p className="text-base font-bold leading-7">
              <Rich text={r[0] ?? ""} />
            </p>
            <dl className="mt-2 space-y-2">
              {columns.slice(1).map((c, ci) => {
                const t = tone(ci + 1);
                return (
                  <div key={ci} className="text-[15px] leading-7">
                    <dt className="mb-0.5 flex items-center gap-2 text-xs font-bold text-muted">
                      {c}
                      {t !== "default" && <span className={"rounded-full px-2 py-0.5 text-[11px] " + TONE_TAG[t]}>{TONE_LABEL[t]}</span>}
                    </dt>
                    <dd><Rich text={r[ci + 1] ?? ""} /></dd>
                  </div>
                );
              })}
            </dl>
          </li>
        ))}
      </ul>
      {/* ≥ sm：真正的表格 */}
      <div className="hidden overflow-x-auto rounded-xl border border-line sm:block">
        <table className="w-full min-w-[480px] border-collapse text-[15px] leading-7">
          <thead>
            <tr>
              {columns.map((c, ci) => {
                const t = tone(ci);
                return (
                  <th key={ci} scope="col" className="border-b border-line bg-sub px-3 py-2 text-left align-top font-bold">
                    {c}
                    {t !== "default" && <span className={"ml-2 rounded-full px-2 py-0.5 text-[11px] " + TONE_TAG[t]}>{TONE_LABEL[t]}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} className="border-b border-line last:border-b-0">
                {r.map((cell, ci) => (
                  ci === 0
                    ? <th key={ci} scope="row" className="px-3 py-2 text-left align-top font-bold"><Rich text={cell} /></th>
                    : <td key={ci} className="px-3 py-2 align-top"><Rich text={cell} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Checklist({ block, slug, id }: { block: Extract<Block, { t: "checklist" }>; slug: string; id: number }) {
  // 同一單元可能有多份清單，key 以單元為準、項目編號加上清單序號前綴避免互相覆蓋
  const [done, save] = useChecked("rb-meth-checklist-" + slug);
  const base = id * 1000;
  const n = block.items.length;
  const count = block.items.reduce((a, _, i) => a + (done.includes(base + i) ? 1 : 0), 0);
  const toggle = (i: number) => save(done.includes(base + i) ? done.filter((x) => x !== base + i) : [...done, base + i]);
  const clear = () => save(done.filter((x) => x < base || x >= base + 1000));
  return (
    <div className="surface rounded-xl border border-line p-4">
      {block.title && <h3 className="mb-1 text-base font-bold">{block.title}</h3>}
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">已完成 {count}/{n}</p>
        <button type="button" onClick={clear} disabled={count === 0} aria-label="全部清除" className="min-h-11 rounded-lg border border-line px-3 text-sm font-bold text-muted disabled:opacity-40">全部清除</button>
      </div>
      <ul className="space-y-2">
        {block.items.map((it, i) => {
          const on = done.includes(base + i);
          return (
            <li key={i}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(i)}
                className={"flex min-h-12 w-full items-start gap-3 rounded-lg border px-3 py-2 text-left text-[15px] leading-7 " + (on ? "border-brand bg-brand-soft" : "border-line bg-card")}>
                <span aria-hidden="true" className={"mt-1 flex size-5 shrink-0 items-center justify-center rounded border-2 text-xs font-black " + (on ? "border-brand bg-brand text-bg" : "border-muted")}>{on ? "✓" : ""}</span>
                <span className={on ? "text-muted" : ""}><Rich text={it} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Blocks({ blocks, slug }: { blocks: Block[]; slug: string }) {
  return (
    <div className="space-y-4">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "p":
            return <p key={i} className="text-[15px] leading-7"><Rich text={b.text} /></p>;
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-6 text-[15px] leading-7 marker:text-brand">
                {b.items.map((it, j) => <li key={j}><Rich text={it} /></li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="list-decimal space-y-1.5 pl-6 text-[15px] leading-7 marker:font-bold marker:text-brand">
                {b.items.map((it, j) => <li key={j}><Rich text={it} /></li>)}
              </ol>
            );
          case "table":
            return <Table key={i} block={b} />;
          case "callout":
            return (
              <aside key={i} className="rounded-r-xl border border-line border-l-4 border-l-brand bg-brand-soft p-4">
                <p className="text-sm font-black text-brand">{b.label}</p>
                <p className="mt-1 text-[15px] leading-7"><Rich text={b.text} /></p>
              </aside>
            );
          case "checklist":
            return <Checklist key={i} block={b} slug={slug} id={i} />;
        }
      })}
    </div>
  );
}
