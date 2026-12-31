"use client";

import { useEffect, useMemo, useState } from "react";
import { Btn, Card, inputCls, Skeleton } from "@/components/shell";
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

const OTHER_EQUIPMENT_PRESETS = ["徒手", "彈力帶", "史密斯", "特殊槓", "雪橇"] as const;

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
    <div className="space-y-4 py-3">
      {/* 頂部標題與新增鈕 */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-brand italic">
            EXERCISE LIBRARY
          </p>
          <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-ink">
            動作庫
          </h1>
          <p className="mt-0.5 text-xs tabular-nums text-muted">
            內建 {EXERCISE_CATALOG.length} 項・我的自訂 {customItems.length} 項
          </p>
        </div>
        <Btn onClick={openCreate} className="shrink-0 px-3.5 py-2 text-xs font-bold">
          ＋ 新增自訂
        </Btn>
      </div>

      {toast && (
        <div
          role="status"
          className="rounded-xl border border-ok/30 bg-ok/10 px-3.5 py-2.5 text-xs font-semibold text-ok"
        >
          ✓ {toast}
        </div>
      )}
      {loadError && (
        <div role="alert" className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-xs text-brand">
          {loadError}
        </div>
      )}

      {/* 搜尋與器材／模式篩選列 */}
      <Card className="space-y-3 p-3.5">
        <div className="relative flex items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋動作、英文或模式"
            aria-label="搜尋動作庫"
            className={`${inputCls} pr-9 text-sm`}
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜尋"
              onClick={() => setQuery("")}
              className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-md text-xs text-muted hover:bg-sub hover:text-ink"
            >
              ✕
            </button>
          )}
        </div>

        {/* 器材分頁膠囊（右側淡出提示可橫向捲動） */}
        <div className="relative">
          <div
            role="tablist"
            aria-label="依器材分類瀏覽"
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
                  className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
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
          <p className="text-[11px] text-muted">
            包含：{activeEquipMeta.desc}
          </p>
        )}

        {/* 動作模式篩選列 */}
        <div className="relative border-t border-line/70 pt-2.5">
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
            className="pointer-events-none absolute inset-y-0 right-0 top-2.5 w-10 bg-linear-to-l from-card via-card/85 to-transparent"
          />
        </div>
      </Card>

      {/* 結果摘要 */}
      <div className="flex items-center justify-between px-1 text-xs text-muted">
        <span className="tabular-nums">顯示 {totalShown} 項動作</span>
        {(query || patternFilter !== "all" || equipTab !== "all") && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setPatternFilter("all");
              setEquipTab("all");
            }}
            className="font-semibold text-brand hover:underline"
          >
            重設篩選
          </button>
        )}
      </div>

      {/* 動作清單 */}
      {loading ? (
        <Skeleton rows={4} />
      ) : groups.length === 0 ? (
        <Card className="py-8 text-center">
          <p className="text-sm font-semibold text-ink">
            {equipTab === "custom" ? "尚未建立自訂動作" : "目前篩選條件下找不到動作"}
          </p>
          <p className="mt-1 text-xs text-muted">
            {equipTab === "custom"
              ? "你可以新增健身房特殊器械或個人慣用命名，排課時會立即出現在搜尋與選擇器中。"
              : "試著切換器材分頁、清除模式篩選，或直接新增為自訂動作。"}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Btn onClick={openCreate} className="text-xs">
              ＋ 新增自訂動作
            </Btn>
            {(query || patternFilter !== "all") && (
              <Btn
                variant="ghost"
                onClick={() => {
                  setQuery("");
                  setPatternFilter("all");
                }}
                className="text-xs"
              >
                清除條件
              </Btn>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <section key={group.groupKey} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-extrabold tracking-wide text-muted">
                  {group.groupLabel}
                </h2>
                <span className="text-[11px] tabular-nums text-muted">
                  {group.items.length} 項
                </span>
              </div>
              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
                {group.items.map((item) => {
                  const customSource = item.isCustom ? customById.get(item.id) : undefined;
                  const visibleAliases = (item.aliases ?? []).slice(0, 3);
                  return (
                    <div key={item.id} className="px-3.5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-ink">{item.name}</span>
                            {item.role === "main" && (
                              <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                                {item.isCompetition ? "比賽主項" : "主項"}
                              </span>
                            )}
                            {item.isCustom && (
                              <span className="rounded border border-line bg-sub px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                                自訂
                              </span>
                            )}
                          </div>
                          {(item.en || visibleAliases.length > 0) && (
                            <p className="mt-0.5 text-xs text-muted">
                              {item.en}
                              {visibleAliases.length > 0
                                ? `${item.en ? "・" : ""}${visibleAliases.join("、")}`
                                : ""}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.equipment && (
                            <span className="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-medium text-muted">
                              {item.equipment}
                            </span>
                          )}
                          {customSource && (
                            <button
                              type="button"
                              onClick={() => openEdit(customSource)}
                              className="min-h-8 rounded-md border border-line bg-sub px-2.5 py-1 text-xs font-semibold text-brand hover:border-brand/50"
                            >
                              編輯
                            </button>
                          )}
                        </div>
                      </div>
                      {item.patterns.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {item.patterns.map((p) => (
                            <span
                              key={p}
                              className="rounded bg-sub px-1.5 py-0.5 text-[10px] font-medium text-muted"
                            >
                              {CATALOG_PATTERN_LABEL[p]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 新增／編輯自訂動作底部抽屜 */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={form.id ? "編輯自訂動作" : "新增自訂動作"}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget && !saving && !deleting) setSheetOpen(false);
          }}
        >
          <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-line bg-bg shadow-2xl sm:rounded-2xl">
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line sm:hidden" />
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-base font-extrabold text-ink">
                {form.id ? "編輯自訂動作" : "新增自訂動作"}
              </h2>
              <button
                type="button"
                aria-label="關閉視窗"
                disabled={saving || deleting}
                onClick={() => setSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sm text-muted hover:bg-sub hover:text-ink"
              >
                ✕
              </button>
            </div>

            <form onSubmit={submitForm} className="space-y-3.5 overflow-y-auto px-4 py-4">
              {formError && (
                <div role="alert" className="rounded-lg bg-brand-soft px-3 py-2 text-xs font-medium text-brand">
                  {formError}
                </div>
              )}

              <label className="block text-xs font-semibold text-muted">
                動作名稱（必填）
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="例：斜坡板單腿深蹲、機械飛鳥夾胸"
                  className={`${inputCls} mt-1 text-sm text-ink`}
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-muted">
                  英文名稱（選填）
                  <input
                    type="text"
                    maxLength={60}
                    value={form.en}
                    onChange={(e) => setForm((f) => ({ ...f, en: e.target.value }))}
                    placeholder="例：Slant Board Squat"
                    className={`${inputCls} mt-1 text-sm text-ink`}
                  />
                </label>
                <label className="block text-xs font-semibold text-muted">
                  別名／縮寫（選填，以逗號分隔）
                  <input
                    type="text"
                    value={form.aliasesText}
                    onChange={(e) => setForm((f) => ({ ...f, aliasesText: e.target.value }))}
                    placeholder="例：斜坡蹲、膝過腳尖蹲"
                    className={`${inputCls} mt-1 text-sm text-ink`}
                  />
                </label>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted">器材分類</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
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
                        className={`min-h-10 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border-brand bg-brand text-white"
                            : "border-line bg-card text-muted hover:text-ink"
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
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          form.equipment === preset
                            ? "border-brand bg-brand-soft text-brand"
                            : "border-line bg-card text-muted"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-muted">動作模式（可複選，最多 4 項）</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CATALOG_PATTERNS.map((p) => {
                    const active = form.patterns.includes(p.key);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => togglePattern(p.key)}
                        className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? "border-brand bg-brand-soft font-semibold text-brand"
                            : "border-line bg-card text-muted hover:text-ink"
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted">屬性</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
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
                      className={`min-h-10 rounded-lg border text-xs font-semibold ${
                        form.role === val
                          ? "border-brand bg-brand-soft text-brand"
                          : "border-line bg-card text-muted"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                {form.id && !form.id.startsWith("hist:") ? (
                  <button
                    type="button"
                    disabled={saving || deleting}
                    onClick={() => void removeCurrent()}
                    className="min-h-10 rounded-lg px-3 text-xs font-semibold text-danger hover:bg-danger/10"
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
