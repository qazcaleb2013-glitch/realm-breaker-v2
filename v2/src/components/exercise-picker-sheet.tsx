"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { inputCls } from "@/components/shell";
import {
  browseExerciseCatalog,
  CATALOG_PATTERNS,
  CATALOG_PATTERN_LABEL,
  countCatalogByEquipment,
  EQUIPMENT_GROUPS,
  type CatalogPatternKey,
  type CustomExerciseInput,
  type EquipmentGroupKey,
  type SearchResultItem,
} from "@/lib/exercise-catalog";

type EquipTab = EquipmentGroupKey | "all" | "custom";

export interface ExercisePickerSheetProps {
  open: boolean;
  initialQuery?: string;
  customEntries?: readonly (string | CustomExerciseInput)[];
  onClose: () => void;
  onSelect: (item: SearchResultItem) => void;
}

/**
 * 排課編輯器「從動作庫選」底部抽屜選擇器（RB-16 混合方向）：
 * - 與「動作庫」頁一致的極簡黑白質感、>=44px 大觸控篩選、1px 細線清單與去重複模式標籤。
 */
export function ExercisePickerSheet({
  open,
  initialQuery = "",
  customEntries = [],
  onClose,
  onSelect,
}: ExercisePickerSheetProps) {
  const [equipTab, setEquipTab] = useState<EquipTab>("barbell");
  const [patternFilter, setPatternFilter] = useState<CatalogPatternKey | "all">("all");
  const [query, setQuery] = useState(initialQuery);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const equipCounts = useMemo(
    () => countCatalogByEquipment(customEntries, patternFilter),
    [customEntries, patternFilter],
  );

  const groups = useMemo(
    () =>
      browseExerciseCatalog(query, {
        equipmentGroup: equipTab,
        pattern: patternFilter,
        customEntries,
        featuredOnlyOnEmpty: false,
      }),
    [query, equipTab, patternFilter, customEntries],
  );

  const totalShown = useMemo(
    () => groups.reduce((acc, g) => acc + g.items.length, 0),
    [groups],
  );

  if (!open) return null;

  const tabs: { key: EquipTab; label: string; count: number }[] = [
    { key: "all", label: "全部", count: equipCounts.all },
    ...EQUIPMENT_GROUPS.map((g) => ({
      key: g.key as EquipTab,
      label: g.shortLabel,
      count: equipCounts[g.key],
    })),
    ...(equipCounts.custom > 0 ? [{ key: "custom" as EquipTab, label: "自訂", count: equipCounts.custom }] : []),
  ];

  const activeEquipMeta = EQUIPMENT_GROUPS.find((g) => g.key === equipTab);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="從動作庫選動作"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[84dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[20px] border border-[var(--rule-strong)] bg-[var(--bg)] shadow-2xl sm:h-[78dvh] sm:rounded-[20px]">
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[var(--rule-strong)] sm:hidden" />

        <div className="flex shrink-0 items-center justify-between border-b border-[var(--rule)] px-5 py-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">從動作庫選動作</h2>
            <p className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
              依器材與動作模式篩選 · 顯示 {totalShown} 項
            </p>
          </div>
          <button
            type="button"
            aria-label="關閉動作庫選擇器"
            onClick={onClose}
            className="rb-touch-btn h-[44px] w-[44px] text-[15px]"
          >
            ✕
          </button>
        </div>

        <div className="shrink-0 space-y-2.5 border-b border-[var(--rule)] bg-[var(--bg)] px-5 py-3">
          <div className="relative flex items-center">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋動作、英文或模式"
              aria-label="在動作庫中搜尋"
              className={`${inputCls} min-h-[46px] pr-11 text-[14px]`}
            />
            {query && (
              <button
                type="button"
                aria-label="清除搜尋"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute right-1 flex h-[40px] w-[40px] items-center justify-center rounded-[10px] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ✕
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="選擇器材分類"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {tabs.map((tab) => {
              const active = equipTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setEquipTab(tab.key)}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border px-3 text-[12.5px] font-medium transition ${
                    active
                      ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">{tab.count}</span>
                </button>
              );
            })}
          </div>

          {activeEquipMeta?.desc && (
            <p className="text-[11.5px] text-[var(--text-muted)]">包含：{activeEquipMeta.desc}</p>
          )}

          <div
            aria-label="依動作模式篩選"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setPatternFilter("all")}
              className={`inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border px-3 text-[12px] font-medium transition ${
                patternFilter === "all"
                  ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                  : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              全部模式
            </button>
            {CATALOG_PATTERNS.map((pat) => {
              const active = patternFilter === pat.key;
              return (
                <button
                  key={pat.key}
                  type="button"
                  onClick={() => setPatternFilter((cur) => (cur === pat.key ? "all" : pat.key))}
                  className={`inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border px-3 text-[12px] font-medium transition ${
                    active
                      ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                      : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {pat.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain pb-[var(--rb-no-nav-pb)] scroll-pb-[var(--rb-no-nav-pb)]">
          {groups.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">找不到符合條件的動作</p>
              <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
                試著切換「全部」器材或清除動作模式篩選。
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setEquipTab("all");
                  setPatternFilter("all");
                }}
                className="rb-touch-btn mt-4 px-4 text-[13px] font-medium text-[var(--text-primary)]"
              >
                顯示全部動作
              </button>
            </div>
          ) : (
            <div>
              {groups.map((group) => (
                <div key={group.groupKey}>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--rule)] bg-[var(--surface-control)] px-5 py-2">
                    <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)]">
                      {group.groupLabel}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {group.items.length} 項
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--rule)] bg-[var(--bg)]">
                    {group.items.map((item) => {
                      const extraPatterns = item.patterns.filter((p) => p !== group.groupKey);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelect(item);
                            onClose();
                          }}
                          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-[var(--surface-control)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[14.5px] font-medium text-[var(--text-primary)]">
                                {item.name}
                              </span>
                              {item.role === "main" && (
                                <span className="rounded-[6px] border border-[var(--rule)] bg-[var(--surface-control)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                                  {item.isCompetition ? "比賽主項" : "主項"}
                                </span>
                              )}
                              {item.isCustom && (
                                <span className="rounded-[6px] border border-[var(--rule)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
                                  自訂
                                </span>
                              )}
                            </div>
                            {(item.en || extraPatterns.length > 0) && (
                              <p className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">
                                {item.en}
                                {extraPatterns.length > 0
                                  ? `${item.en ? " · " : ""}${extraPatterns.map((p) => CATALOG_PATTERN_LABEL[p]).join(" / ")}`
                                  : ""}
                              </p>
                            )}
                          </div>
                          {item.equipment && (
                            <span className="shrink-0 text-[12px] text-[var(--text-muted)]">
                              {item.equipment}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
