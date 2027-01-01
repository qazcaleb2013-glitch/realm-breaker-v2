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
 * 排課編輯器「從動作庫選」底部抽屜（Bottom Sheet）選擇器：
 * - 手機由底部滑出，提供與「動作庫」頁一致的器材分類、動作模式篩選與即時搜尋
 * - 大觸控列設計，點一下動作即填入排課欄位並關閉抽屜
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="從動作庫選動作"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[84dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-bg shadow-2xl sm:h-[78dvh] sm:rounded-2xl">
        {/* 手機拖曳條 */}
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" />

        {/* 標題列 */}
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <div>
            <h2 className="text-base font-extrabold text-ink">從動作庫選動作</h2>
            <p className="text-[11px] tabular-nums text-muted">
              依器材與動作模式篩選・目前顯示 {totalShown} 項
            </p>
          </div>
          <button
            type="button"
            aria-label="關閉動作庫選擇器"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-semibold text-muted hover:bg-sub hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* 搜尋與器材／模式篩選區 */}
        <div className="shrink-0 space-y-2.5 border-b border-line bg-card px-4 py-3">
          <div className="relative flex items-center">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋動作、英文或模式"
              aria-label="在動作庫中搜尋"
              className={`${inputCls} pr-9 text-sm`}
            />
            {query && (
              <button
                type="button"
                aria-label="清除搜尋"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-md text-xs text-muted hover:bg-sub hover:text-ink"
              >
                ✕
              </button>
            )}
          </div>

          {/* 器材分頁（右側淡出提示可橫向捲動） */}
          <div className="relative">
            <div
              role="tablist"
              aria-label="選擇器材分類"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-10 [scrollbar-width:none]"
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
                    className={`flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-sub text-muted"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-card via-card/85 to-transparent"
            />
          </div>

          {activeEquipMeta?.desc && (
            <p className="text-[11px] text-muted">包含：{activeEquipMeta.desc}</p>
          )}

          {/* 動作模式篩選 */}
          <div className="relative">
            <div
              aria-label="依動作模式篩選"
              className="flex items-center gap-1.5 overflow-x-auto pr-10 [scrollbar-width:none]"
            >
              <button
                type="button"
                onClick={() => setPatternFilter("all")}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  patternFilter === "all"
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-bg text-muted hover:text-ink"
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
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "border-brand bg-brand-soft text-brand"
                        : "border-line bg-bg text-muted hover:text-ink"
                    }`}
                  >
                    {pat.shortLabel}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-card via-card/85 to-transparent"
            />
          </div>
        </div>

        {/* 動作列表 */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {groups.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-ink">找不到符合條件的動作</p>
              <p className="mt-1 text-xs text-muted">
                試著切換「全部」器材或清除動作模式篩選。
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setEquipTab("all");
                  setPatternFilter("all");
                }}
                className="mt-3 rounded-lg border border-line bg-card px-3.5 py-2 text-xs font-semibold text-brand"
              >
                顯示全部動作
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {groups.map((group) => (
                <div key={group.groupKey}>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line/70 bg-sub/95 px-4 py-1.5 backdrop-blur-xs">
                    <span className="text-[11px] font-bold tracking-wide text-muted">
                      {group.groupLabel}
                    </span>
                    <span className="text-[10px] tabular-nums text-muted">
                      {group.items.length} 項
                    </span>
                  </div>
                  <div className="divide-y divide-line/50 bg-card">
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
                          className="flex min-h-13 w-full items-center justify-between gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-brand-soft/40 active:bg-brand-soft/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-ink">{item.name}</span>
                              {item.role === "main" && (
                                <span className="rounded border border-line bg-sub px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                                  {item.isCompetition ? "比賽主項" : "主項"}
                                </span>
                              )}
                              {item.isCustom && (
                                <span className="rounded border border-line bg-sub px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                  自訂
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted">
                              {item.en}
                              {extraPatterns.length > 0
                                ? `${item.en ? "・" : ""}${extraPatterns.map((p) => CATALOG_PATTERN_LABEL[p]).join(" / ")}`
                                : ""}
                            </p>
                          </div>
                          {item.equipment && (
                            <span className="shrink-0 text-[11px] font-medium text-muted">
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
