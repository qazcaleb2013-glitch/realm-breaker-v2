/**
 * 品牌啟動／載入畫面（RB-16 混合方向）：
 * 自然置中呈現官方 /rb-logo.svg（深色純白、淺色自動轉濃墨黑），配極簡線性載入狀態條。
 */
export function BrandSplash({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      aria-label="載入中"
      className={`flex w-full flex-col items-center justify-between bg-[var(--bg)] text-[var(--text-primary)] ${
        compact ? "min-h-[65dvh] py-12" : "min-h-dvh pb-[max(52px,env(safe-area-inset-bottom))] pt-[max(44px,env(safe-area-inset-top))]"
      }`}
    >
      <div className="flex flex-1 flex-col items-center justify-center px-9">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/rb-logo.svg"
          alt="Realm Breaker"
          width={855}
          height={1086}
          className={`rb-logo-auto w-auto ${compact ? "h-28" : "h-44"}`}
        />
        <p className="mt-7 text-xs font-medium tracking-[0.26em] text-[var(--text-muted)]">
          RB 力量訓練系統
        </p>
      </div>

      <div className="flex flex-col items-center gap-3.5 px-9">
        <div className="h-[2px] w-[52px] overflow-hidden rounded-full bg-[var(--rule)]" aria-hidden="true">
          <div className="rb-splash-bar h-full w-7 rounded-full bg-[var(--text-primary)]" />
        </div>
        <p className="font-mono text-[10.5px] tracking-[0.12em] text-[var(--text-dim)]">
          REALM BREAKER · V2
        </p>
      </div>
    </div>
  );
}
