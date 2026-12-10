import Link from "next/link";
import { METHODOLOGY_INTRO, METHODOLOGY_TITLE, UNITS } from "@/lib/methodology";

export function MethodologyIndex({ basePath }: { basePath: string }) {
  const intro = ([] as string[]).concat(METHODOLOGY_INTRO as string | string[]);
  return (
    <div className="space-y-4 pb-6">
      <header className="pt-2">
        <p className="rb-kicker">METHODOLOGY</p>
        <h1 className="rb-title mt-1 text-2xl">方法論</h1>
        <p className="mt-3 text-base font-bold leading-7">{METHODOLOGY_TITLE}</p>
        {intro.map((t, i) => <p key={i} className="mt-2 text-[15px] leading-7 text-muted">{t}</p>)}
      </header>
      <ul className="space-y-3">
        {UNITS.map((u) => (
          <li key={u.slug}>
            <Link href={`${basePath}/${u.slug}`} className="surface block min-h-14 rounded-xl border border-line p-4 active:scale-[.99]">
              <p className="rb-kicker">{u.slug === "review" ? "REVIEW" : `單元${u.no}`}</p>
              <h2 className="mt-1 text-lg font-bold leading-7">{u.title}</h2>
              {u.mechanism && (
                <p className="mt-2 text-[15px] leading-7">
                  <span className="mr-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">核心機制</span>
                  {u.mechanism}
                </p>
              )}
              {u.bestFor && (
                <p className="mt-2 text-[15px] leading-7">
                  <span className="mr-2 rounded-full bg-sub px-2 py-0.5 text-xs font-bold text-muted">最適合情境</span>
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
