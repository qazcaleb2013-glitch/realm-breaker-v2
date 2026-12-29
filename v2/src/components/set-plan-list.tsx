import type { SetPlanRow } from "@/lib/set-plan";

/**
 * 本動作計畫一覽。重量是學員照著上槓的數字，不能用省略號切掉：
 * 窄螢幕或「大字」放不下時，次數和強度整組換到下一行。
 */
export function SetPlanList({ rows }: { rows: SetPlanRow[] }) {
  return (
    <div className="mt-2 rounded-lg bg-bg px-3 py-2">
      <p className="text-xs font-semibold text-muted">本動作計畫</p>
      <ul className="mt-1 space-y-0.5">
        {rows.map((row) => (
          <li key={row.setNo}
            className={`flex min-w-0 items-baseline gap-2 rounded px-1.5 py-0.5 text-sm ${row.status === "current" ? "bg-brand-soft font-semibold" : row.status === "done" ? "text-muted" : ""}`}>
            <span className="w-16 shrink-0 whitespace-nowrap">{row.status === "done" ? "✓ " : ""}第 {row.setNo} 組</span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="mr-auto tabular-nums">{row.loadLabel.replace(/ kg/g, "\u00a0kg")}</span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="whitespace-nowrap tabular-nums">{row.repsLabel}</span>
                <span className="text-xs text-muted">{row.effortLabel}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
