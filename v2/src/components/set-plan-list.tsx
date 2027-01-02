import type { SetPlanRow } from "@/lib/set-plan";

/**
 * 本動作計畫一覽。重量是學員照著上槓的數字，不能用省略號切掉：
 * 窄螢幕或「大字」放不下時，次數和強度整組換到下一行。
 */
export function SetPlanList({ rows }: { rows: SetPlanRow[] }) {
  return (
    <div className="mt-2 rounded-[12px] border border-[var(--rule)] bg-[var(--surface-input)] px-3 py-2.5">
      <p className="rb-kicker">本動作計畫組數</p>
      <ul className="mt-1.5 divide-y divide-[var(--rule)]">
        {rows.map((row) => (
          <li
            key={row.setNo}
            className={`flex min-w-0 items-baseline gap-2 py-1.5 text-[13px] ${
              row.status === "current"
                ? "font-semibold text-[var(--text-primary)]"
                : row.status === "done"
                  ? "text-[var(--text-muted)]"
                  : "text-[var(--text-secondary)]"
            }`}
          >
            <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums">
              {row.status === "done" ? "✓ " : ""}第 {row.setNo} 組
              {row.roleLabel ? (
                <span className={`ml-1.5 ${row.status === "current" ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>
                  {row.roleLabel}
                </span>
              ) : null}
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="mr-auto break-words font-mono text-xs tabular-nums">
                {row.loadLabel.replace(/ kg/g, "\u00a0kg")}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="whitespace-nowrap font-mono text-xs tabular-nums">{row.repsLabel}</span>
                <span className="text-[11.5px] text-[var(--text-muted)]">{row.effortLabel}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
