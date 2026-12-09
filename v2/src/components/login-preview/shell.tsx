import Link from "next/link";
import { LOGIN_DESIGNS } from "./meta";

/** 預覽頁上方的小浮條：回索引、上一個、下一個。 */
export function PreviewBar({ n }: { n: number }) {
  const d = LOGIN_DESIGNS[n - 1];
  const prev = n === 1 ? 10 : n - 1;
  const next = n === 10 ? 1 : n + 1;
  return (
    <nav className="lp-bar" aria-label="範本切換">
      <Link href="/login-preview" className="lp-bar-btn" aria-label="回到索引">
        ☰
      </Link>
      <Link href={`/login-preview/${prev}`} className="lp-bar-btn" aria-label="上一個範本">
        ‹
      </Link>
      <span className="lp-bar-title">
        <b>{n}/10</b> {d.name}
      </span>
      <Link href={`/login-preview/${next}`} className="lp-bar-btn" aria-label="下一個範本">
        ›
      </Link>
    </nav>
  );
}

export function Mark({ className = "" }: { className?: string }) {
  return <div role="img" aria-label="Realm Breaker" className={`lp-mark ${className}`} />;
}
