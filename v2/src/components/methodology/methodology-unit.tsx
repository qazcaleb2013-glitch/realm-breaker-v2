"use client";

import Link from "next/link";
import { getUnit, neighbours } from "@/lib/methodology";
import { Blocks, Rich, useChecked } from "./blocks";

function SelfCheck({ slug, items }: { slug: string; items: string[] }) {
  const [done, save] = useChecked("rb-meth-sc-" + slug);
  const count = items.reduce((a, _, i) => a + (done.includes(i) ? 1 : 0), 0);
  return (
    <section aria-labelledby="self-check" className="surface rounded-xl border border-line p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="self-check" className="text-lg font-bold">自我檢核</h2>
        <p className="text-sm text-muted" aria-live="polite">已勾 {count}/{items.length}</p>
      </div>
      <ol className="mt-3 space-y-3">
        {items.map((q, i) => {
          const on = done.includes(i);
          return (
            <li key={i} className="flex items-start gap-3">
              <span className="mt-1 w-6 shrink-0 text-right text-sm font-black text-brand">{i + 1}.</span>
              <p className="min-w-0 flex-1 text-[15px] leading-7"><Rich text={q} /></p>
              <button type="button" role="checkbox" aria-checked={on} aria-label={`第 ${i + 1} 題：我答得出來`}
                onClick={() => save(on ? done.filter((x) => x !== i) : [...done, i])}
                className={"min-h-12 shrink-0 rounded-lg border px-3 text-sm font-bold " + (on ? "border-brand bg-brand text-bg" : "border-line text-muted")}>
                {on ? "✓ 答得出來" : "我答得出來"}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function MethodologyUnit({ slug, basePath }: { slug: string; basePath: string }) {
  const unit = getUnit(slug);
  if (!unit) return null;
  const { prev, next } = neighbours(slug);
  const isReview = slug === "review";
  return (
    <article className="space-y-6 pb-8">
      <header className="pt-2">
        <Link href={basePath} aria-label="返回方法論索引" className="inline-flex min-h-11 items-center text-sm font-bold text-brand">← 返回方法論</Link>
        <p className="rb-kicker mt-1">{isReview ? "REVIEW" : `單元${unit.no}`}</p>
        <h1 className="mt-1 text-2xl leading-8">{unit.title}</h1>
        {!isReview && (unit.mechanism || unit.bestFor) && (
          <dl className="mt-3 space-y-2 text-[15px] leading-7">
            {unit.mechanism && <div><dt className="inline-block rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">核心機制</dt><dd className="mt-1">{unit.mechanism}</dd></div>}
            {unit.bestFor && <div><dt className="inline-block rounded-full bg-sub px-2 py-0.5 text-xs font-bold text-muted">最適合情境</dt><dd className="mt-1">{unit.bestFor}</dd></div>}
          </dl>
        )}
        <nav aria-label="本單元章節" className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          {unit.sections.map((s, i) => (
            <a key={i} href={`#sec-${i}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line bg-card px-3 text-sm font-bold text-muted">{s.title}</a>
          ))}
          {unit.selfCheck.length > 0 && <a href="#self-check" className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line bg-card px-3 text-sm font-bold text-muted">自我檢核</a>}
        </nav>
      </header>

      {unit.sections.map((s, i) => (
        <section key={i} id={`sec-${i}`} className="scroll-mt-20 space-y-3">
          <h2 className="text-xl leading-8">{s.title}</h2>
          <Blocks blocks={s.blocks} slug={slug} />
        </section>
      ))}

      {unit.selfCheck.length > 0 && <SelfCheck slug={slug} items={unit.selfCheck} />}

      <nav aria-label="單元導覽" className="grid grid-cols-2 gap-3">
        {prev ? (
          <Link href={`${basePath}/${prev.slug}`} className="surface flex min-h-20 flex-col justify-center rounded-xl border border-line p-3">
            <span className="text-xs font-bold text-muted">← 上一單元</span>
            <span className="mt-1 text-[15px] font-bold leading-6">{prev.title}</span>
          </Link>
        ) : <span />}
        {next ? (
          <Link href={`${basePath}/${next.slug}`} className="surface col-start-2 flex min-h-20 flex-col justify-center rounded-xl border border-brand p-3 text-right">
            <span className="text-xs font-bold text-brand">下一單元 →</span>
            <span className="mt-1 text-[15px] font-bold leading-6">{next.title}</span>
          </Link>
        ) : null}
      </nav>
    </article>
  );
}
