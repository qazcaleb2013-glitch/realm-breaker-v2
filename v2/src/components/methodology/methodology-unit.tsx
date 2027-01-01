"use client";

import Link from "next/link";
import { getUnit, neighbours } from "@/lib/methodology";
import { Blocks, Rich, useChecked } from "./blocks";

function SelfCheck({ slug, items }: { slug: string; items: string[] }) {
  const [done, save] = useChecked("rb-meth-sc-" + slug);
  const count = items.reduce((a, _, i) => a + (done.includes(i) ? 1 : 0), 0);
  return (
    <section aria-labelledby="self-check" className="border-t border-[var(--rule)] pt-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="self-check" className="text-[17px] font-semibold text-[var(--text-primary)]">
          自我檢核
        </h2>
        <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums" aria-live="polite">
          已勾 {count}/{items.length}
        </p>
      </div>
      <ol className="mt-3 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
        {items.map((q, i) => {
          const on = done.includes(i);
          return (
            <li key={i} className="flex items-start gap-3 py-3.5">
              <span className="mt-1 w-6 shrink-0 text-right font-mono text-[13px] font-medium text-[var(--text-muted)]">
                {i + 1}.
              </span>
              <p className="min-w-0 flex-1 text-[14.5px] leading-[1.65] text-[var(--text-primary)]">
                <Rich text={q} />
              </p>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={`第 ${i + 1} 題：我答得出來`}
                onClick={() => save(on ? done.filter((x) => x !== i) : [...done, i])}
                className={`min-h-[44px] shrink-0 rounded-[12px] border px-3 text-[12.5px] font-medium transition ${
                  on
                    ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                }`}
              >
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
      <header className="border-b border-[var(--rule)] pb-4 pt-2">
        <Link
          href={basePath}
          aria-label="返回方法論索引"
          className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          ← 返回方法論
        </Link>
        <p className="rb-kicker mt-1">{isReview ? "REVIEW" : `單元 ${unit.no}`}</p>
        <h1 className="rb-page-title mt-1">{unit.title}</h1>
        {!isReview && (unit.mechanism || unit.bestFor) && (
          <dl className="mt-3 space-y-2 text-[14px] leading-[1.6]">
            {unit.mechanism && (
              <div>
                <dt className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
                  核心機制
                </dt>
                <dd className="mt-0.5 text-[var(--text-primary)]">{unit.mechanism}</dd>
              </div>
            )}
            {unit.bestFor && (
              <div>
                <dt className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
                  最適合情境
                </dt>
                <dd className="mt-0.5 text-[var(--text-secondary)]">{unit.bestFor}</dd>
              </div>
            )}
          </dl>
        )}
        <nav aria-label="本單元章節" className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
          {unit.sections.map((s, i) => (
            <a
              key={i}
              href={`#sec-${i}`}
              className="rb-touch-btn shrink-0 px-3 text-[13px] font-medium"
            >
              {s.title}
            </a>
          ))}
          {unit.selfCheck.length > 0 && (
            <a href="#self-check" className="rb-touch-btn shrink-0 px-3 text-[13px] font-medium">
              自我檢核
            </a>
          )}
        </nav>
      </header>

      {unit.sections.map((s, i) => (
        <section key={i} id={`sec-${i}`} className="scroll-mt-20 space-y-3">
          <h2 className="text-[19px] font-semibold leading-[1.35] text-[var(--text-primary)]">{s.title}</h2>
          <Blocks blocks={s.blocks} slug={slug} />
        </section>
      ))}

      {unit.selfCheck.length > 0 && <SelfCheck slug={slug} items={unit.selfCheck} />}

      <nav aria-label="單元導覽" className="grid grid-cols-2 gap-3 border-t border-[var(--rule)] pt-5">
        {prev ? (
          <Link
            href={`${basePath}/${prev.slug}`}
            className="flex min-h-[76px] flex-col justify-center rounded-[14px] border border-[var(--border-control)] bg-[var(--surface-control)] p-3.5"
          >
            <span className="font-mono text-[11px] text-[var(--text-muted)]">← 上一單元</span>
            <span className="mt-1 text-[14px] font-semibold leading-snug text-[var(--text-primary)]">
              {prev.title}
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={`${basePath}/${next.slug}`}
            className="col-start-2 flex min-h-[76px] flex-col justify-center rounded-[14px] border border-[var(--border-control-strong)] bg-[var(--surface-control)] p-3.5 text-right"
          >
            <span className="font-mono text-[11px] text-[var(--text-muted)]">下一單元 →</span>
            <span className="mt-1 text-[14px] font-semibold leading-snug text-[var(--text-primary)]">
              {next.title}
            </span>
          </Link>
        ) : null}
      </nav>
    </article>
  );
}
