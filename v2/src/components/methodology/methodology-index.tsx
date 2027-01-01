import Link from "next/link";
import { PageHeader } from "@/components/shell";
import { METHODOLOGY_INTRO, METHODOLOGY_TITLE, UNITS } from "@/lib/methodology";

export function MethodologyIndex({ basePath }: { basePath: string }) {
  const intro = ([] as string[]).concat(METHODOLOGY_INTRO as string | string[]);
  return (
    <div className="space-y-5 pb-6">
      <div className="border-b border-[var(--rule)] pb-4">
        <PageHeader kicker="METHODOLOGY" title="方法論" />
        <p className="mt-3 text-[15.5px] font-semibold leading-[1.5] text-[var(--text-primary)]">
          {METHODOLOGY_TITLE}
        </p>
        {intro.map((t, i) => (
          <p key={i} className="mt-2 text-[14px] leading-[1.65] text-[var(--text-muted)]">
            {t}
          </p>
        ))}
      </div>

      <ul className="divide-y divide-[var(--rule)] border-b border-[var(--rule)]">
        {UNITS.map((u) => (
          <li key={u.slug}>
            <Link
              href={`${basePath}/${u.slug}`}
              className="block py-4 transition hover:opacity-85 active:opacity-75"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
                    {u.slug === "review" ? "REVIEW" : `單元 ${u.no}`}
                  </p>
                  <h2 className="mt-1 text-[16.5px] font-semibold leading-[1.35] text-[var(--text-primary)]">
                    {u.title}
                  </h2>
                </div>
                <span className="mt-1 shrink-0 text-[var(--text-muted)]" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </span>
              </div>
              {u.mechanism && (
                <p className="mt-2 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                  <span className="mr-2 font-mono text-[11px] font-medium text-[var(--text-muted)]">
                    核心機制
                  </span>
                  {u.mechanism}
                </p>
              )}
              {u.bestFor && (
                <p className="mt-1 text-[13px] leading-[1.6] text-[var(--text-muted)]">
                  <span className="mr-2 font-mono text-[11px] font-medium text-[var(--text-dim)]">
                    最適情境
                  </span>
                  {u.bestFor}
                </p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
