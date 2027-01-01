"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, inputCls, PageHeader, Skeleton } from "@/components/shell";
import { api, ApiError } from "@/lib/client";
import {
  browseExerciseCatalog,
  CATALOG_PATTERNS,
  CATALOG_PATTERN_LABEL,
  countCatalogByEquipment,
  EQUIPMENT_GROUPS,
  EQUIPMENT_GROUP_DEFAULT_DETAIL,
  EXERCISE_CATALOG,
  type CatalogPatternKey,
  type CatalogRole,
  type EquipmentGroupKey,
} from "@/lib/exercise-catalog";
import type { CustomExerciseEntry } from "@/lib/types";

type EquipTab = EquipmentGroupKey | "all" | "custom";

interface FormState {
  id?: string;
  name: string;
  en: string;
  aliasesText: string;
  equipmentGroup: EquipmentGroupKey;
  equipment: string;
  patterns: CatalogPatternKey[];
  role: CatalogRole;
}

const EMPTY_FORM: FormState = {
  name: "",
  en: "",
  aliasesText: "",
  equipmentGroup: "barbell",
  equipment: "槓鈴",
  patterns: ["squat"],
  role: "accessory",
};

const OTHER_EQUIPMENT_PRESETS = ["徒手", "彈力帶", "史密斯", "特殊槓"] as const;

export default function CoachLibraryPage() {
  const [customItems, setCustomItems] = useState<CustomExerciseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [equipTab, setEquipTab] = useState<EquipTab>("barbell");
  const [patternFilter, setPatternFilter] = useState<CatalogPatternKey | "all">("all");
  const [query, setQuery] = useState("");

  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ items: CustomExerciseEntry[] }>("/api/coach/custom-exercises")
      .then((res) => {
        if (!alive) return;
        setCustomItems(res.items ?? []);
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(e instanceof ApiError ? e.message : "載入自訂動作失敗");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !deleting) setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen, saving, deleting]);

  const equipCounts = useMemo(
    () => countCatalogByEquipment(customItems, patternFilter),
    [customItems, patternFilter],
  );

  const groups = useMemo(
    () =>
      browseExerciseCatalog(query, {
        equipmentGroup: equipTab,
        pattern: patternFilter,
        customEntries: customItems,
        featuredOnlyOnEmpty: false,
      }),
    [query, equipTab, patternFilter, customItems],
  );

  const totalShown = useMemo(
    () => groups.reduce((acc, g) => acc + g.items.length, 0),
    [groups],
  );

  const customById = useMemo(() => {
    const m = new Map<string, CustomExerciseEntry>();
    for (const c of customItems) {
      if (c.id) m.set(c.id, c);
    }
    return m;
  }, [customItems]);

  function openCreate() {
    const defaultGroup: EquipmentGroupKey =
      equipTab !== "all" && equipTab !== "custom" ? equipTab : "barbell";
    setForm({
      name: query.trim(),
      en: "",
      aliasesText: "",
      equipmentGroup: defaultGroup,
      equipment: EQUIPMENT_GROUP_DEFAULT_DETAIL[defaultGroup],
      patterns: patternFilter !== "all" ? [patternFilter] : ["squat"],
      role: "accessory",
    });
    setFormError("");
    setSheetOpen(true);
  }

  function openEdit(entry: CustomExerciseEntry) {
    const eg = entry.equipmentGroup ?? "other";
    setForm({
      id: entry.id,
      name: entry.name,
      en: entry.en ?? "",
      aliasesText: (entry.aliases ?? []).join("、"),
      equipmentGroup: eg,
      equipment: entry.equipment ?? EQUIPMENT_GROUP_DEFAULT_DETAIL[eg],
      patterns: entry.patterns?.length ? [...entry.patterns] : [],
      role: entry.role ?? "accessory",
    });
    setFormError("");
    setSheetOpen(true);
  }

  function togglePattern(key: CatalogPatternKey) {
    setForm((prev) => {
      const has = prev.patterns.includes(key);
      if (has) return { ...prev, patterns: prev.patterns.filter((p) => p !== key) };
      if (prev.patterns.length >= 4) return prev;
      return { ...prev, patterns: [...prev.patterns, key] };
    });
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!form.name.trim()) {
      setFormError("請填寫動作名稱");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        name: form.name.trim(),
        en: form.en.trim() || undefined,
        aliases: form.aliasesText
          .split(/[,，、\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
        equipmentGroup: form.equipmentGroup,
        equipment: form.equipment.trim() || EQUIPMENT_GROUP_DEFAULT_DETAIL[form.equipmentGroup],
        patterns: form.patterns,
        role: form.role,
      };
      const res = await api<{ entry: CustomExerciseEntry; items: CustomExerciseEntry[] }>(
        "/api/coach/custom-exercises",
        { method: form.id ? "PATCH" : "POST", body: payload },
      );
      setCustomItems(res.items ?? []);
      setSheetOpen(false);
      setToast(form.id ? `已更新「${res.entry.name}」` : `已新增自訂動作「${res.entry.name}」`);
      setTimeout(() => setToast(""), 3500);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "儲存失敗，請稍後再試");
    } finally {
      setSaving(false);
    }
  }

  async function removeCurrent() {
    if (!form.id) return;
    setDeleting(true);
    setFormError("");
    try {
      const res = await api<{ removed: boolean; items: CustomExerciseEntry[] }>(
        `/api/coach/custom-exercises?id=${encodeURIComponent(form.id)}`,
        { method: "DELETE" },
      );
      setCustomItems(res.items ?? []);
      setSheetOpen(false);
      setToast(`已移除「${form.name}」`);
      setTimeout(() => setToast(""), 3500);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "刪除失敗，請稍後再試");
    } finally {
      setDeleting(false);
    }
  }

  const tabs: { key: EquipTab; label: string; count: number }[] = [
    { key: "all", label: "全部", count: equipCounts.all },
    ...EQUIPMENT_GROUPS.map((g) => ({
      key: g.key as EquipTab,
      label: g.label,
      count: equipCounts[g.key],
    })),
    { key: "custom", label: "我的自訂", count: equipCounts.custom },
  ];

  const activeEquipMeta = EQUIPMENT_GROUPS.find((g) => g.key === equipTab);

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        kicker="EXERCISE LIBRARY"
        title="動作庫"
        sub={
          <span className="font-mono tabular-nums">
            內建 {EXERCISE_CATALOG.length} 項 · 我的自訂 {customItems.length} 項
          </span>
        }
        right={
          <Btn onClick={openCreate} className="shrink-0 px-3.5 text-[13px] font-semibold">
            ＋ 新增自訂
          </Btn>
        }
      />

      {toast && (
        <div
          role="status"
          className="rounded-[12px] border border-[var(--rule-strong)] bg-[var(--surface-control)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--text-primary)]"
        >
          ✓ {toast}
        </div>
      )}
      {loadError && (
        <div role="alert" className="rounded-[12px] bg-brand-soft px-3.5 py-2.5 text-[13px] text-[var(--accent)]">
          {loadError}
        </div>
      )}

      {/* 搜尋與器材／模式篩選列（零厚重卡片，>=44px 大觸控） */}
      <div className="space-y-3 border-y border-[var(--rule)] py-3.5">
        <div className="relative flex items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋動作、英文或模式"
            aria-label="搜尋動作庫"
            className={`${inputCls} min-h-[48px] pr-11 text-[14px]`}
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜尋"
              onClick={() => setQuery("")}
              className="absolute right-1 flex h-[40px] w-[40px] items-center justify-center rounded-[10px] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              ✕
            </button>
          )}
        </div>

        {/* 器材分頁 */}
        <div
          role="tablist"
          aria-label="依器材分類瀏覽"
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
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border px-3 text-[13px] font-medium transition ${
                  active
                    ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                    : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11.5px] opacity-80 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {activeEquipMeta?.desc && (
          <p className="text-[12px] text-[var(--text-muted)]">包含：{activeEquipMeta.desc}</p>
        )}

        {/* 動作模式篩選列 */}
        <div
          aria-label="依動作模式篩選"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-[var(--rule)] pt-2.5"
        >
          <button
            type="button"
            onClick={() => setPatternFilter("all")}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border px-3 text-[12.5px] font-medium transition ${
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
                className={`inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border px-3 text-[12.5px] font-medium transition ${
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

      {/* 結果摘要 */}
      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
        <span className="font-mono tabular-nums">顯示 {totalShown} 項動作</span>
        {(query || patternFilter !== "all" || equipTab !== "all") && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setPatternFilter("all");
              setEquipTab("all");
            }}
            className="min-h-[44px] px-1 font-medium text-[var(--text-primary)] underline underline-offset-2"
          >
            重設篩選
          </button>
        )}
      </div>

      {/* 動作清單（零外框 1px 細線、去重複分類標籤、中性主項標籤、純文字器材） */}
      {loading ? (
        <Skeleton rows={4} />
      ) : groups.length === 0 ? (
        <div className="border-y border-[var(--rule)] py-10 text-center">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            {equipTab === "custom" ? "尚未建立自訂動作" : "目前篩選條件下找不到動作"}
          </p>
          <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">
            {equipTab === "custom"
              ? "你可以新增健身房特殊器械或個人慣用命名，排課時會立即出現在搜尋與選擇器中。"
              : "試著切換器材分頁、清除模式篩選，或直接新增為自訂動作。"}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Btn onClick={openCreate} className="text-[13px]">
              ＋ 新增自訂動作
            </Btn>
            {(query || patternFilter !== "all") && (
              <Btn
                variant="ghost"
                onClick={() => {
                  setQuery("");
                  setPatternFilter("all");
                }}
                className="text-[13px]"
              >
                清除條件
              </Btn>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.groupKey}>
              <div className="flex items-center justify-between pb-2">
                <h2 className="font-mono text-[11px] font-medium tracking-[0.09em] text-[var(--text-muted)]">
                  {group.groupLabel}
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {group.items.length} 項
                </span>
              </div>
              <ul className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
                {group.items.map((item) => {
                  const customSource = item.isCustom ? customById.get(item.id) : undefined;
                  const visibleAliases = (item.aliases ?? []).slice(0, 3);
                  // 去重複分類標籤：已經在該模式分組底下就不再重複列相同標籤
                  const extraPatterns = item.patterns.filter((p) => p !== group.groupKey);
                  return (
                    <li key={item.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-medium text-[var(--text-primary)]">
                              {item.name}
                            </span>
                            {item.role === "main" && (
                              <span className="rounded-[6px] border border-[var(--rule)] bg-[var(--surface-control)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-secondary)]">
                                {item.isCompetition ? "比賽主項" : "主項"}
                              </span>
                            )}
                            {item.isCustom && (
                              <span className="rounded-[6px] border border-[var(--rule)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-muted)]">
                                自訂
                              </span>
                            )}
                          </div>
                          {(item.en || visibleAliases.length > 0) && (
                            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                              {item.en}
                              {visibleAliases.length > 0
                                ? `${item.en ? " · " : ""}${visibleAliases.join("、")}`
                                : ""}
                            </p>
                          )}
                          {extraPatterns.length > 0 && (
                            <p className="mt-1 text-[11.5px] text-[var(--text-dim)]">
                              {extraPatterns.map((p) => CATALOG_PATTERN_LABEL[p]).join(" · ")}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {item.equipment && (
                            <span className="text-[12px] text-[var(--text-muted)]">{item.equipment}</span>
                          )}
                          {customSource && (
                            <button
                              type="button"
                              onClick={() => openEdit(customSource)}
                              className="rb-touch-btn px-3 text-[12.5px] font-medium text-[var(--text-primary)]"
                            >
                              編輯
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* 新增／編輯自訂動作底部抽屜 */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={form.id ? "編輯自訂動作" : "新增自訂動作"}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget && !saving && !deleting) setSheetOpen(false);
          }}
        >
          <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[20px] border border-[var(--rule-strong)] bg-[var(--bg)] shadow-2xl sm:rounded-[20px]">
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--rule-strong)] sm:hidden" />
            <div className="flex items-center justify-between border-b border-[var(--rule)] px-5 py-3.5">
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                {form.id ? "編輯自訂動作" : "新增自訂動作"}
              </h2>
              <button
                type="button"
                aria-label="關閉視窗"
                disabled={saving || deleting}
                onClick={() => setSheetOpen(false)}
                className="rb-touch-btn h-[44px] w-[44px] text-[15px]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={submitForm} className="space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-[var(--rb-no-nav-pb)] scroll-pb-[var(--rb-no-nav-pb)]">
              {formError && (
                <div role="alert" className="rounded-[12px] bg-brand-soft px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
                  {formError}
                </div>
              )}

              <label className="block text-[12px] font-medium text-[var(--text-muted)]">
                動作名稱（必填）
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="例：斜坡板單腿深蹲、機械飛鳥夾胸"
                  className={`${inputCls} mt-1.5 text-[14px]`}
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-[12px] font-medium text-[var(--text-muted)]">
                  英文名稱（選填）
                  <input
                    type="text"
                    maxLength={60}
                    value={form.en}
                    onChange={(e) => setForm((f) => ({ ...f, en: e.target.value }))}
                    placeholder="例：Slant Board Squat"
                    className={`${inputCls} mt-1.5 text-[14px]`}
                  />
                </label>
                <label className="block text-[12px] font-medium text-[var(--text-muted)]">
                  別名／縮寫（選填，以逗號分隔）
                  <input
                    type="text"
                    value={form.aliasesText}
                    onChange={(e) => setForm((f) => ({ ...f, aliasesText: e.target.value }))}
                    placeholder="例：斜坡蹲、膝過腳尖蹲"
                    className={`${inputCls} mt-1.5 text-[14px]`}
                  />
                </label>
              </div>

              <div>
                <p className="text-[12px] font-medium text-[var(--text-muted)]">器材分類</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {EQUIPMENT_GROUPS.map((g) => {
                    const active = form.equipmentGroup === g.key;
                    return (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            equipmentGroup: g.key,
                            equipment: EQUIPMENT_GROUP_DEFAULT_DETAIL[g.key],
                          }))
                        }
                        className={`min-h-[44px] rounded-[12px] border px-2 text-[13px] font-medium transition ${
                          active
                            ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                            : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {g.shortLabel}
                      </button>
                    );
                  })}
                </div>
                {form.equipmentGroup === "other" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {OTHER_EQUIPMENT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, equipment: preset }))}
                        className={`min-h-[40px] rounded-[10px] border px-3 text-[12px] font-medium ${
                          form.equipment === preset
                            ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                            : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-[12px] font-medium text-[var(--text-muted)]">動作模式（可複選，最多 4 項）</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CATALOG_PATTERNS.map((p) => {
                    const active = form.patterns.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => togglePattern(p.key)}
                        className={`min-h-[44px] rounded-[12px] border px-3 text-[12.5px] font-medium transition ${
                          active
                            ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                            : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[12px] font-medium text-[var(--text-muted)]">屬性</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(
                    [
                      ["accessory", "輔助項"],
                      ["main", "主項"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, role: val }))}
                      className={`min-h-[44px] rounded-[12px] border text-[13px] font-medium transition ${
                        form.role === val
                          ? "border-[var(--text-primary)] bg-[var(--cta-bg)] text-[var(--cta-text)]"
                          : "border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] pt-4">
                {form.id && !form.id.startsWith("hist:") ? (
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => void removeCurrent()}
                    className="min-h-[44px] rounded-[12px] px-3 text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    {deleting ? "刪除中…" : "刪除"}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Btn
                    type="button"
                    variant="ghost"
                    disabled={saving || deleting}
                    onClick={() => setSheetOpen(false)}
                  >
                    取消
                  </Btn>
                  <Btn type="submit" disabled={saving || deleting}>
                    {saving ? "儲存中…" : form.id ? "儲存變更" : "新增動作"}
                  </Btn>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
