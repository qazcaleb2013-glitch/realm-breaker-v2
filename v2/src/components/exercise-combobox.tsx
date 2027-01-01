"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { inputCls } from "@/components/shell";
import {
  CATALOG_PATTERNS,
  CATALOG_PATTERN_LABEL,
  matchPatternKeys,
  searchExerciseCatalog,
  type CatalogPatternKey,
  type CustomExerciseInput,
  type SearchResultItem,
} from "@/lib/exercise-catalog";

export interface ExerciseComboboxProps {
  value: string;
  disabled?: boolean;
  placeholder?: string;
  customNames?: readonly (string | CustomExerciseInput)[];
  onChange: (value: string) => void;
  onSelectEntry?: (item: SearchResultItem) => void;
}

const norm = (s: string) => s.trim().replace(/\s+/g, "").toLowerCase();

/**
 * 教練排課動作名稱自動完成輸入框：
 * - 支援前綴與子字串比對（中文名稱、英文名稱、別名與縮寫）
 * - 輸入動作模式（例：垂直拉、水平推、髖鉸鏈、深蹲）或類別（核心、單腳）時列出該類所有動作
 * - 依動作模式分組顯示；支援觸控與鍵盤操作，手機鍵盤開啟時仍好按好捲動
 * - 允許自由輸入自訂動作，並於下次帶出教練常用自訂名稱
 */
export function ExerciseCombobox({
  value,
  disabled = false,
  placeholder = "搜尋動作或模式",
  customNames = [],
  onChange,
  onSelectEntry,
}: ExerciseComboboxProps) {
  const uid = useId();
  const listId = `ex-list-${uid}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const [open, setOpen] = useState(false);
  /** 點選快速模式膠囊時的臨時篩選（不會覆蓋輸入框文字，直到真正挑了某個動作） */
  const [chipPattern, setChipPattern] = useState<CatalogPatternKey | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const effectiveQuery = chipPattern ? CATALOG_PATTERN_LABEL[chipPattern] : value;

  const groups = useMemo(
    () => searchExerciseCatalog(effectiveQuery, customNames),
    [effectiveQuery, customNames],
  );

  const flatItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  // 確保 activeIdx 落在合法範圍內（純衍生值，避免在 effect 中呼叫 setState）
  const safeActiveIdx = flatItems.length === 0 ? -1 : Math.min(Math.max(activeIdx, 0), flatItems.length - 1);

  const trimmed = value.trim();
  const isPurePatternQuery = useMemo(
    () => trimmed.length > 0 && matchPatternKeys(trimmed).exact.length > 0,
    [trimmed],
  );
  const hasExactMatch = useMemo(() => {
    if (!trimmed) return true;
    const nq = norm(trimmed);
    return flatItems.some((it) => norm(it.name) === nq);
  }, [trimmed, flatItems]);

  // 鍵盤切換選項時自動捲進可視範圍
  useEffect(() => {
    if (!open || safeActiveIdx < 0) return;
    optionRefs.current.get(safeActiveIdx)?.scrollIntoView({ block: "nearest" });
  }, [open, safeActiveIdx]);

  // 點擊元件外自動收起
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setChipPattern(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function pick(item: SearchResultItem) {
    setChipPattern(null);
    setOpen(false);
    setActiveIdx(0);
    if (onSelectEntry) onSelectEntry(item);
    else onChange(item.name);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(0);
      } else if (flatItems.length > 0) {
        setActiveIdx((i) => (i + 1) % flatItems.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(Math.max(0, flatItems.length - 1));
      } else if (flatItems.length > 0) {
        setActiveIdx((i) => (i - 1 + flatItems.length) % flatItems.length);
      }
      return;
    }
    if (e.key === "Enter" && open && safeActiveIdx >= 0 && flatItems[safeActiveIdx]) {
      e.preventDefault();
      pick(flatItems[safeActiveIdx]);
      return;
    }
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setChipPattern(null);
      }
    }
  }

  const quickChips = useMemo(
    () => CATALOG_PATTERNS.filter((p) => p.quickChip || p.key === "arms" || p.key === "shoulders" || p.key === "calves"),
    [],
  );

  // 計算每個 item 在 flatItems 中的全域索引，供 aria 與鍵盤高亮使用
  const groupOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const g of groups) {
      offsets.push(acc);
      acc += g.items.length;
    }
    return offsets;
  }, [groups]);

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !disabled}
          aria-controls={open && !disabled ? listId : undefined}
          aria-activedescendant={open && safeActiveIdx >= 0 ? `${listId}-opt-${safeActiveIdx}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          className={`${inputCls} pr-9 text-sm font-medium text-ink placeholder:font-normal placeholder:text-muted`}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            // 手機鍵盤彈出時將輸入框帶到可視區，保留下拉顯示空間
            requestAnimationFrame(() => {
              inputRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
            });
          }}
          onChange={(e) => {
            setChipPattern(null);
            setActiveIdx(0);
            setOpen(true);
            onChange(e.target.value);
          }}
          onKeyDown={handleKeyDown}
        />
        {!disabled && (value ? (
          <button
            type="button"
            aria-label="清除動作名稱"
            onPointerDown={(e) => {
              e.preventDefault();
              setChipPattern(null);
              setActiveIdx(0);
              onChange("");
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-md text-xs text-muted hover:bg-sub hover:text-ink"
          >
            ✕
          </button>
        ) : (
          <button
            type="button"
            aria-label={open ? "收合動作庫" : "展開動作庫"}
            onPointerDown={(e) => {
              e.preventDefault();
              setOpen((v) => !v);
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-md text-xs text-muted hover:bg-sub hover:text-ink"
          >
            {open ? "▲" : "▾"}
          </button>
        ))}
      </div>

      {open && !disabled && (
        <div
          className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-line bg-card shadow-xl"
          role="region"
          aria-label="動作庫搜尋結果"
        >
          {/* 快速動作模式篩選列：單手點一下即可看整個模式的動作 */}
          <div className="relative border-b border-line bg-sub">
            <div className="flex items-center gap-1.5 overflow-x-auto px-2.5 py-2 pr-10 [scrollbar-width:none]">
              {chipPattern && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setChipPattern(null);
                    setActiveIdx(0);
                  }}
                  className="shrink-0 rounded-full border border-brand bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand"
                >
                  {CATALOG_PATTERN_LABEL[chipPattern]} ✕
                </button>
              )}
              {quickChips.map((pat) => {
                const active = chipPattern === pat.key || (!chipPattern && norm(value) === norm(pat.label));
                return (
                  <button
                    key={pat.key}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setChipPattern((cur) => (cur === pat.key ? null : pat.key));
                      setActiveIdx(0);
                    }}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-card text-muted hover:border-brand/50 hover:text-ink"
                    }`}
                  >
                    {pat.shortLabel}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-linear-to-l from-sub via-sub/85 to-transparent"
            />
          </div>

          {/* 依動作模式分組的搜尋結果清單 */}
          <div
            id={listId}
            role="listbox"
            className="max-h-64 overflow-y-auto overscroll-contain divide-y divide-line/60 pb-2 scroll-pb-2"
          >
            {groups.length > 0 ? (
              groups.map((group, gIdx) => {
                const baseOffset = groupOffsets[gIdx] ?? 0;
                return (
                  <div key={group.groupKey} role="group" aria-label={group.groupLabel}>
                    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line/60 bg-sub/95 px-3 py-1.5 backdrop-blur-xs">
                      <span className="text-[11px] font-bold tracking-wide text-muted">
                        {group.groupLabel}
                      </span>
                      <span className="text-[10px] tabular-nums text-muted">
                        {group.items.length} 項
                      </span>
                    </div>
                    <div className="divide-y divide-line/40">
                      {group.items.map((item, iIdx) => {
                        const globalIdx = baseOffset + iIdx;
                        const isActive = globalIdx === safeActiveIdx;
                        return (
                          <button
                            key={item.id}
                            id={`${listId}-opt-${globalIdx}`}
                            ref={(el) => {
                              if (el) optionRefs.current.set(globalIdx, el);
                              else optionRefs.current.delete(globalIdx);
                            }}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIdx(globalIdx)}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              pick(item);
                            }}
                            className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                              isActive ? "bg-brand-soft/60" : "hover:bg-sub/70"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-ink">
                                  {item.name}
                                </span>
                                {item.role === "main" && (
                                  <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                                    {item.isCompetition ? "比賽主項" : "主項"}
                                  </span>
                                )}
                                {item.isCustom && (
                                  <span className="shrink-0 rounded border border-line bg-sub px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                    常用自訂
                                  </span>
                                )}
                              </div>
                              {(item.en || item.matchedAlias) && (
                                <p className="mt-0.5 truncate text-[11px] text-muted">
                                  {item.en}
                                  {item.matchedAlias ? `${item.en ? "・" : ""}別名：${item.matchedAlias}` : ""}
                                </p>
                              )}
                            </div>
                            {item.equipment && (
                              <span className="shrink-0 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                {item.equipment}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="px-3 py-4 text-center text-xs text-muted">
                動作庫中找不到「{trimmed}」，可直接保留為自訂名稱
              </div>
            )}
          </div>

          {/* 自由輸入自訂名稱提示列（純動作模式關鍵字如「垂直拉」不顯示，避免誤存模式名） */}
          {trimmed && !hasExactMatch && !chipPattern && !isPurePatternQuery && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setOpen(false);
              }}
              className="flex min-h-11 w-full items-center justify-between gap-2 border-t border-line bg-sub px-3 py-2 text-left text-xs hover:bg-brand-soft/40"
            >
              <span className="min-w-0 truncate font-medium text-ink">
                使用自訂動作「<b className="text-brand">{trimmed}</b>」
              </span>
              <span className="shrink-0 text-[10px] text-muted">儲存後會自動記住</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
