"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, ErrorList, Skeleton } from "@/components/shell";
import { api, useRemote } from "@/lib/client";
import { haptic } from "@/lib/haptics";
import {
  DEFAULT_SHARE_CARD_OPTIONS,
  SHARE_CARD_BG_PRESETS,
  SHARE_CARD_LAYOUTS,
  activeVolumeStats,
  formatBestSet,
  formatDurationSeconds,
  formatE1rm,
  formatSessionRpe,
  formatShareDate,
  formatTonnageKg,
  formatVsLastWeek,
  shareCardFilename,
  type ShareCardData,
  type ShareCardOptions,
  type ShareCardVolumeScope,
} from "@/lib/share-card";
import {
  canvasToPngBlob,
  loadBrandLogo,
  renderShareCard,
  type PhotoSource,
} from "@/lib/share-card-render";
import {
  MAX_VIDEO_EXPORT_SECONDS,
  exportVideoWithOverlay,
  videoExportSupported,
  type VideoOverlayExportResult,
} from "@/lib/share-card-video";

type MediaMode = "photo" | "video";

function detectIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

async function decodePhotoFile(file: File): Promise<{ source: PhotoSource; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, cleanup: () => bitmap.close() };
    } catch {
      // 退回 HTMLImageElement 解碼
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode_failed"));
      el.src = url;
    });
    if (typeof img.decode === "function") {
      try {
        await img.decode();
      } catch {
        // 已完成 onload，可繼續繪製
      }
    }
    return { source: img, cleanup: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function probeVideoDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const timer = setTimeout(() => {
      v.removeAttribute("src");
      resolve(null);
    }, 6000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null;
      v.removeAttribute("src");
      resolve(dur);
    };
    v.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    v.src = url;
  });
}

export function ShareCardModal({
  dayId,
  initialCard,
  onClose,
}: {
  dayId: string;
  initialCard?: ShareCardData | null;
  onClose: () => void;
}) {
  const { data, error } = useRemote(
    () =>
      initialCard
        ? Promise.resolve({ card: initialCard })
        : api<{ card: ShareCardData }>(`/api/student/share-card?dayId=${encodeURIComponent(dayId)}`),
    `share-card:${dayId}`,
  );
  const card = data?.card ?? null;

  const [options, setOptions] = useState<ShareCardOptions>(DEFAULT_SHARE_CARD_OPTIONS);
  const [mediaMode, setMediaMode] = useState<MediaMode>("photo");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [photo, setPhoto] = useState<{ source: PhotoSource; name: string; cleanup: () => void } | null>(null);
  const [videoSource, setVideoSource] = useState<{ file: File; url: string; durationSec: number | null } | null>(null);
  const [exportedVideo, setExportedVideo] = useState<VideoOverlayExportResult | null>(null);
  const [videoExporting, setVideoExporting] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [mediaError, setMediaError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [shareHint, setShareHint] = useState("");
  const [isIos] = useState<boolean>(() => detectIos());
  const [canExportVideo] = useState<boolean>(() => videoExportSupported());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const readyFileRef = useRef<File | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const photoCleanupRef = useRef<(() => void) | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const exportedVideoUrlRef = useRef<string | null>(null);
  const exportSignalRef = useRef<{ aborted: boolean } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const layoutBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const layoutIndex = Math.max(
    0,
    SHARE_CARD_LAYOUTS.findIndex((item) => item.id === options.layout),
  );
  const currentLayout = SHARE_CARD_LAYOUTS[layoutIndex] ?? SHARE_CARD_LAYOUTS[0];

  function invalidateExportedVideo() {
    if (exportedVideoUrlRef.current) {
      URL.revokeObjectURL(exportedVideoUrlRef.current);
      exportedVideoUrlRef.current = null;
    }
    setExportedVideo(null);
  }

  function updateOptions(updater: (prev: ShareCardOptions) => ShareCardOptions) {
    invalidateExportedVideo();
    setOptions(updater);
  }

  function selectLayout(id: ShareCardOptions["layout"]) {
    haptic("tap");
    updateOptions((prev) => ({ ...prev, layout: id }));
    layoutBtnRefs.current[id]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  function stepLayout(delta: -1 | 1) {
    const nextIdx = (layoutIndex + delta + SHARE_CARD_LAYOUTS.length) % SHARE_CARD_LAYOUTS.length;
    selectLayout(SHARE_CARD_LAYOUTS[nextIdx].id);
  }

  function onPreviewTouchStart(e: React.TouchEvent) {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function onPreviewTouchEnd(e: React.TouchEvent) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 38 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    stepLayout(dx < 0 ? 1 : -1);
  }

  useEffect(() => {
    let active = true;
    void loadBrandLogo().then((img) => {
      if (active) setLogo(img);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (exportSignalRef.current) exportSignalRef.current.aborted = true;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      if (exportedVideoUrlRef.current) URL.revokeObjectURL(exportedVideoUrlRef.current);
      photoCleanupRef.current?.();
    };
  }, []);

  // 每次數據、版型、背景、媒體模式或開關變更時，預先產生 1080×1920 PNG File 與預覽 URL。
  // 影片模式下繪製成 videoOverlay（透明底加保護漸層）直接即時疊在預覽 <video> 上。
  useEffect(() => {
    if (!card) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);
      try {
        renderShareCard({
          canvas,
          card,
          options,
          photo: mediaMode === "photo" ? (photo?.source ?? null) : null,
          logo,
          videoOverlay: mediaMode === "video",
        });
      } catch {
        setRendering(false);
        return;
      }
      void canvasToPngBlob(canvas)
        .then((blob) => {
          if (cancelled) return;
          const filename = shareCardFilename(card, options.transparent);
          const file = new File([blob], filename, { type: "image/png" });
          const nextUrl = URL.createObjectURL(blob);
          const prevUrl = previewUrlRef.current;
          readyFileRef.current = file;
          previewUrlRef.current = nextUrl;
          setPreviewUrl(nextUrl);
          if (prevUrl) URL.revokeObjectURL(prevUrl);
        })
        .catch(() => {
          if (!cancelled) setShareHint("圖片產生失敗，請再試一次。");
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 40);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [card, options, photo, logo, mediaMode]);

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMediaError("");
    setShareHint("");
    try {
      const decoded = await decodePhotoFile(file);
      photoCleanupRef.current?.();
      photoCleanupRef.current = decoded.cleanup;
      setPhoto({ source: decoded.source, name: file.name, cleanup: decoded.cleanup });
      setMediaMode("photo");
      updateOptions((prev) => ({ ...prev, transparent: false }));
      haptic("tap");
    } catch {
      const isHeic = /\.heic$|\.heif$/i.test(file.name) || /heic|heif/i.test(file.type);
      setMediaError(
        isHeic
          ? "目前瀏覽器無法解碼 HEIC 格式照片，請改選 JPG 或 PNG 圖片，或在手機相簿以相容格式分享。"
          : "無法讀取這張圖片，請改選其他 JPG、PNG 或 WebP 照片。",
      );
    }
  }

  function clearPhoto() {
    photoCleanupRef.current?.();
    photoCleanupRef.current = null;
    setPhoto(null);
    setMediaError("");
  }

  async function handleVideoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMediaError("");
    setShareHint("");
    invalidateExportedVideo();
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    const url = URL.createObjectURL(file);
    videoUrlRef.current = url;
    const durationSec = await probeVideoDuration(url);
    setVideoSource({ file, url, durationSec });
    setMediaMode("video");
    haptic("tap");
  }

  function clearVideo() {
    if (exportSignalRef.current) exportSignalRef.current.aborted = true;
    invalidateExportedVideo();
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoSource(null);
    setVideoExporting(false);
    setVideoProgress(0);
    setMediaError("");
    setShareHint("");
  }

  async function handleExportVideo() {
    if (!card || !videoSource || videoExporting) return;
    setMediaError("");
    setShareHint("");
    invalidateExportedVideo();
    const signal = { aborted: false };
    exportSignalRef.current = signal;
    setVideoExporting(true);
    setVideoProgress(1);
    try {
      const result = await exportVideoWithOverlay({
        sourceFile: videoSource.file,
        card,
        options,
        logo,
        onProgress: (pct) => setVideoProgress(pct),
        signal,
      });
      if (signal.aborted) {
        URL.revokeObjectURL(result.url);
        return;
      }
      exportedVideoUrlRef.current = result.url;
      setExportedVideo(result);
      haptic("success");
      setShareHint(
        `疊加影片已匯出（${result.width}×${result.height} ${result.ext.toUpperCase()}${result.clipped ? `，已截取前 ${MAX_VIDEO_EXPORT_SECONDS} 秒` : ""}${result.hasAudio ? "，保留原音" : "，無音軌"}），可直接分享或下載。`,
      );
    } catch (err) {
      if (!signal.aborted) {
        setMediaError(err instanceof Error ? err.message : "影片匯出失敗，建議改用透明貼紙 PNG。");
      }
    } finally {
      if (exportSignalRef.current === signal) exportSignalRef.current = null;
      setVideoExporting(false);
    }
  }

  function handleCancelVideoExport() {
    if (exportSignalRef.current) {
      exportSignalRef.current.aborted = true;
    }
    setVideoExporting(false);
    setVideoProgress(0);
    setShareHint("已取消影片匯出。");
  }

  function triggerDownloadFile(url: string | null, filename: string | null) {
    if (!url || !filename) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    haptic("success");
  }

  function shareFileSynchronously(file: File | null, fallbackUrl: string | null, label: "圖片" | "影片") {
    if (!file) {
      setShareHint(`${label}正在準備中，請稍候再點一次。`);
      return;
    }
    setShareHint("");
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function"
    ) {
      let canShare = false;
      try {
        canShare = navigator.canShare({ files: [file] });
      } catch {
        canShare = false;
      }
      if (canShare) {
        // 必須在按鈕點擊的同步呼叫鏈內觸發，符合 iOS Safari 與主畫面 PWA 限制
        void navigator
          .share({
            files: [file],
            title: "Realm Breaker 訓練打卡",
          })
          .then(() => {
            haptic("success");
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === "AbortError") return;
            triggerDownloadFile(fallbackUrl, file.name);
            setShareHint(
              isIos && label === "圖片"
                ? "系統分享無法開啟，已改為下載；你也可以直接長按上方圖片儲存到相簿。"
                : `系統分享無法開啟，已自動改為下載${label}。`,
            );
          });
        return;
      }
    }
    triggerDownloadFile(fallbackUrl, file.name);
    setShareHint(
      isIos && label === "圖片"
        ? "此瀏覽器不支援直接分享檔案，請長按上方圖片儲存到相簿後發佈限動。"
        : `目前瀏覽器不支援系統分享檔案，已直接下載${label}檔案。`,
    );
  }

  function handleSharePhoto() {
    shareFileSynchronously(readyFileRef.current, previewUrlRef.current, "圖片");
  }

  function handleDownloadPhoto() {
    const file = readyFileRef.current;
    if (!file || !previewUrlRef.current) return;
    triggerDownloadFile(previewUrlRef.current, file.name);
    setShareHint(
      isIos
        ? "已送出下載；若要直接存進相簿，也可長按上方預覽圖片選擇「儲存到照片」。"
        : "已下載 1080×1920 PNG 圖片。",
    );
  }

  function handleShareVideo() {
    if (!exportedVideo) return;
    shareFileSynchronously(exportedVideo.file, exportedVideo.url, "影片");
  }

  function handleDownloadVideo() {
    if (!exportedVideo) return;
    triggerDownloadFile(exportedVideo.url, exportedVideo.file.name);
    setShareHint(`已下載 ${exportedVideo.ext.toUpperCase()} 疊加影片。`);
  }

  const toggle = (key: keyof ShareCardOptions) => {
    haptic("tap");
    updateOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setVolumeScope = (scope: ShareCardVolumeScope) => {
    haptic("tap");
    updateOptions((prev) => ({ ...prev, volumeScope: scope }));
  };

  const vol = card ? activeVolumeStats(card, options.includeWarmup, options.volumeScope) : null;
  const vsLastWeekLabel = card && vol ? formatVsLastWeek(vol.vsLastWeek, options.volumeScope) : null;
  const durationLabel = card ? formatDurationSeconds(card.durationSeconds) : null;
  const bestSetLabel = card ? formatBestSet(card.bestMainSet) : null;
  const e1rmLabel = card ? formatE1rm(card.estimatedE1rmKg) : null;
  const rpeLabel = card ? formatSessionRpe(card.sessionRpe) : null;
  const hasWarmupForScope = card
    ? options.volumeScope === "main"
      ? card.hasMainWarmupSets
      : card.hasWarmupSets
    : false;
  const warmupTonnagePreview = card
    ? options.volumeScope === "main"
      ? card.mainTonnageWithWarmupKg
      : card.tonnageWithWarmupKg
    : 0;

  const dataToggles: {
    key: keyof ShareCardOptions;
    label: string;
    detail: string;
    available: boolean;
    highlight?: boolean;
  }[] = card
    ? [
        {
          key: "showVsLastWeek",
          label: "比上週變化",
          detail: vsLastWeekLabel ?? "上週無同口徑紀錄",
          available: Boolean(vsLastWeekLabel),
          highlight: Boolean(vol?.vsLastWeek && vol.vsLastWeek.deltaPct > 0),
        },
        {
          key: "showPrList",
          label: "突破 PR 清單",
          detail: card.prItems.length > 0 ? `今日突破 ${card.prItems.length} 項 PR` : "當日無新紀錄",
          available: card.prItems.length > 0,
          highlight: card.prItems.length > 0,
        },
        {
          key: "includeWarmup",
          label: "包含熱身組",
          detail: hasWarmupForScope ? `含熱身 ${formatTonnageKg(warmupTonnagePreview)}` : "此口徑無熱身組",
          available: hasWarmupForScope,
        },
        {
          key: "showBestSet",
          label: "主項最佳組",
          detail: bestSetLabel ?? "當日無主項紀錄",
          available: Boolean(bestSetLabel),
        },
        {
          key: "showE1rm",
          label: "估計 e1RM",
          detail: e1rmLabel ?? "無可用推估值",
          available: Boolean(e1rmLabel),
        },
        {
          key: "showSetsReps",
          label: options.volumeScope === "main" ? "主項組數與次數" : "總組數與次數",
          detail: vol ? `${vol.sets} 組 · ${vol.reps} 下` : "無組數紀錄",
          available: Boolean(vol && vol.sets > 0),
        },
        {
          key: "showSessionRpe",
          label: "單次 RPE",
          detail: rpeLabel ?? "未記錄",
          available: Boolean(rpeLabel),
        },
        {
          key: "showDuration",
          label: "執行時間",
          detail: durationLabel ? `${durationLabel}（預設關閉）` : "未記錄",
          available: Boolean(durationLabel),
        },
        {
          key: "showDate",
          label: "訓練日期",
          detail: formatShareDate(card.date),
          available: Boolean(card.date),
        },
        {
          key: "showDayName",
          label: "訓練日名稱",
          detail: card.dayName,
          available: Boolean(card.dayName),
        },
        {
          key: "showStudentName",
          label: "顯示姓名",
          detail: card.studentName ? `${card.studentName}（預設隱藏）` : "未設定姓名",
          available: Boolean(card.studentName),
        },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-card-title"
    >
      <div className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-line bg-card text-ink shadow-2xl sm:rounded-2xl">
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            <p className="rb-kicker">CHECK-IN CARD</p>
            <h2 id="share-card-title" className="truncate text-base font-extrabold leading-tight">
              訓練打卡分享圖
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉打卡圖視窗"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-bg text-sm font-bold text-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* 內容區：上方常駐完整 9:16 預覽區，下方獨立捲動設定區 */}
        {!card ? (
          <div className="flex-1 overflow-y-auto px-4 py-4 pb-6 scroll-pb-6">
            {error ? <ErrorList message={error} /> : <Skeleton rows={4} />}
          </div>
        ) : (
          <>
            {/* 隱藏的 1080×1920 算圖畫布 */}
            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

            {/* 固定 9:16 即時預覽區（支援左右滑動或箭頭切換 7 款風格） */}
            <div className="flex shrink-0 flex-col items-center border-b border-line bg-sub/45 px-3 py-2">
              <div
                className="flex w-full items-center justify-center gap-3"
                onTouchStart={onPreviewTouchStart}
                onTouchEnd={onPreviewTouchEnd}
              >
                <button
                  type="button"
                  onClick={() => stepLayout(-1)}
                  aria-label="上一個打卡圖風格"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-lg font-bold text-ink shadow-sm hover:border-brand/60 hover:text-brand"
                >
                  ‹
                </button>
                <div
                  className="relative h-[264px] w-[149px] shrink-0 overflow-hidden rounded-2xl border border-line shadow-lg sm:h-[304px] sm:w-[171px]"
                  style={
                    mediaMode === "photo" && options.transparent
                      ? {
                          backgroundColor: "#1e1e24",
                          backgroundImage:
                            "linear-gradient(45deg, #2b2b34 25%, transparent 25%), linear-gradient(-45deg, #2b2b34 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2b2b34 75%), linear-gradient(-45deg, transparent 75%, #2b2b34 75%)",
                          backgroundSize: "18px 18px",
                          backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
                        }
                      : { backgroundColor: "#0a0a0b" }
                  }
                >
                  {mediaMode === "video" && videoSource && (
                    <video
                      src={videoSource.url}
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt={`${card.dayName} 訓練打卡分享圖預覽`}
                      className={`relative block h-full w-full object-contain ${mediaMode === "video" ? "pointer-events-none" : ""}`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-muted">
                      產生預覽中…
                    </div>
                  )}
                  {rendering && (
                    <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white">
                      更新中
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => stepLayout(1)}
                  aria-label="下一個打卡圖風格"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-lg font-bold text-ink shadow-sm hover:border-brand/60 hover:text-brand"
                >
                  ›
                </button>
              </div>

              {/* 頁點指示（7 款）與規格資訊 */}
              <div className="mt-1.5 flex items-center gap-1.5" aria-label="風格頁碼">
                {SHARE_CARD_LAYOUTS.map((item) => {
                  const active = item.id === options.layout;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectLayout(item.id)}
                      aria-label={`切換為${item.label}`}
                      aria-current={active ? "true" : undefined}
                      className={`h-1.5 rounded-full transition-all ${
                        active ? "w-5 bg-brand" : "w-1.5 bg-line hover:bg-muted"
                      }`}
                    />
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] tabular-nums text-muted">
                <span className="font-bold text-ink">{currentLayout.label}</span>（{layoutIndex + 1}/{SHARE_CARD_LAYOUTS.length}）·{" "}
                {options.volumeScope === "main" ? "主項容量" : "整體容量"} ·{" "}
                {mediaMode === "video"
                  ? videoSource
                    ? "影片即時疊加"
                    : "影片模式"
                  : options.transparent
                    ? "透明貼紙 PNG"
                    : photo
                      ? "自選照片背景"
                      : "內建背景"}
              </p>
            </div>

            {/* 可捲動的設定區 */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 pb-6 scroll-pb-6">
              {/* 1. 橫向滑動風格選擇列（7 款） */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-ink">打卡風格（{SHARE_CARD_LAYOUTS.length} 款）</p>
                  <span className="text-[10.5px] text-muted">左右滑動預覽或橫向挑選</span>
                </div>
                <div
                  data-noswipe
                  className="no-scrollbar -mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-0.5"
                  role="radiogroup"
                  aria-label="打卡圖風格"
                >
                  {SHARE_CARD_LAYOUTS.map((item) => {
                    const active = options.layout === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          layoutBtnRefs.current[item.id] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => selectLayout(item.id)}
                        className={`min-h-12 min-w-[104px] shrink-0 snap-center rounded-xl border px-2.5 py-1.5 text-left transition ${
                          active
                            ? "border-brand bg-brand-soft text-brand"
                            : "border-line bg-bg text-ink hover:border-brand/50"
                        }`}
                      >
                        <span className="block text-xs font-extrabold">{item.label}</span>
                        <span className="mt-0.5 block whitespace-nowrap text-[10px] text-muted">{item.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 容量計算口徑：整體容量 vs 主項容量 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-ink">總噸位計算範圍</p>
                  <span className="text-[10.5px] text-muted">比上週亦同步套用此口徑</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="總噸位計算範圍">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={options.volumeScope === "all"}
                    onClick={() => setVolumeScope("all")}
                    className={`flex min-h-11 flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left transition ${
                      options.volumeScope === "all"
                        ? "border-brand bg-brand-soft text-ink"
                        : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
                    }`}
                  >
                    <span className="text-xs font-extrabold">整體容量（預設）</span>
                    <span className="text-[10.5px] tabular-nums text-muted">
                      {formatTonnageKg(options.includeWarmup ? card.tonnageWithWarmupKg : card.tonnageWorkingKg)}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={options.volumeScope === "main"}
                    disabled={!card.hasMainSets}
                    onClick={() => setVolumeScope("main")}
                    className={`flex min-h-11 flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left transition disabled:opacity-40 ${
                      options.volumeScope === "main"
                        ? "border-brand bg-brand-soft text-ink"
                        : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
                    }`}
                  >
                    <span className="text-xs font-extrabold">主項容量</span>
                    <span className="text-[10.5px] tabular-nums text-muted">
                      {card.hasMainSets
                        ? formatTonnageKg(options.includeWarmup ? card.mainTonnageWithWarmupKg : card.mainTonnageWorkingKg)
                        : "當日無主項紀錄"}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. 背景素材：照片 / 影片模式切換 */}
              <div className="space-y-2 rounded-xl border border-line bg-bg p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-card p-0.5" role="tablist" aria-label="背景媒體類型">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mediaMode === "photo"}
                      onClick={() => {
                        haptic("tap");
                        setMediaMode("photo");
                        setMediaError("");
                      }}
                      className={`h-7 rounded-md px-2.5 text-xs font-extrabold transition ${
                        mediaMode === "photo"
                          ? "bg-brand text-[var(--rb-ink-on-brand)]"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      照片 / 背景
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mediaMode === "video"}
                      onClick={() => {
                        haptic("tap");
                        setMediaMode("video");
                        setMediaError("");
                      }}
                      className={`h-7 rounded-md px-2.5 text-xs font-extrabold transition ${
                        mediaMode === "video"
                          ? "bg-brand text-[var(--rb-ink-on-brand)]"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      套用到影片
                    </button>
                  </div>

                  {mediaMode === "photo" && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={options.transparent}
                      onClick={() => toggle("transparent")}
                      className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-extrabold transition ${
                        options.transparent
                          ? "border-brand bg-brand text-[var(--rb-ink-on-brand)]"
                          : "border-line bg-card text-muted hover:border-brand/50 hover:text-ink"
                      }`}
                    >
                      <span>{options.transparent ? "✓ 透明貼紙" : "透明貼紙"}</span>
                    </button>
                  )}
                </div>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handlePhotoChange(e)}
                  className="hidden"
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => void handleVideoChange(e)}
                  className="hidden"
                />

                {mediaMode === "photo" ? (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand/45 bg-brand-soft px-3 text-xs font-extrabold text-brand hover:bg-brand/20"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect x="3" y="5" width="18" height="14" rx="2" />
                          <circle cx="9" cy="11" r="2" />
                          <path d="M21 16l-5-5-4 4-2-2-5 5" />
                        </svg>
                        <span>{photo ? "更換背景照片" : "從相簿選照片 / 拍照"}</span>
                      </button>
                      {photo && (
                        <button
                          type="button"
                          onClick={clearPhoto}
                          className="min-h-10 shrink-0 rounded-lg border border-line bg-card px-3 text-xs font-bold text-muted hover:text-ink"
                        >
                          移除照片
                        </button>
                      )}
                    </div>

                    {!options.transparent && !photo && (
                      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="內建背景樣式">
                        {SHARE_CARD_BG_PRESETS.map((bg) => {
                          const active = options.bgPreset === bg.id;
                          return (
                            <button
                              key={bg.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                haptic("tap");
                                updateOptions((prev) => ({ ...prev, bgPreset: bg.id }));
                              }}
                              className={`h-8 rounded-lg border text-xs font-bold transition ${
                                active
                                  ? "border-brand bg-brand-soft text-brand"
                                  : "border-line bg-card text-muted hover:text-ink"
                              }`}
                            >
                              {bg.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed text-muted">
                      {options.transparent
                        ? "透明貼紙會輸出透明背景 PNG，可直接貼到 Instagram 限動照片或影片上。"
                        : "照片完全在你的裝置端處理，不會上傳到伺服器。"}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={videoExporting}
                        onClick={() => videoInputRef.current?.click()}
                        className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand/45 bg-brand-soft px-3 text-xs font-extrabold text-brand hover:bg-brand/20 disabled:opacity-50"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect x="2" y="6" width="15" height="12" rx="2" />
                          <path d="M17 10l5-3v10l-5-3z" />
                        </svg>
                        <span>{videoSource ? "更換訓練影片" : "從相簿選一段影片"}</span>
                      </button>
                      {videoSource && !videoExporting && (
                        <button
                          type="button"
                          onClick={clearVideo}
                          className="min-h-10 shrink-0 rounded-lg border border-line bg-card px-3 text-xs font-bold text-muted hover:text-ink"
                        >
                          移除影片
                        </button>
                      )}
                    </div>

                    {videoSource && (
                      <p className="truncate text-[11px] font-semibold tabular-nums text-ink">
                        已選：{videoSource.file.name}
                        {videoSource.durationSec !== null ? `（${Math.round(videoSource.durationSec)} 秒）` : ""}
                        {videoSource.durationSec !== null && videoSource.durationSec > MAX_VIDEO_EXPORT_SECONDS
                          ? ` · 超過 ${MAX_VIDEO_EXPORT_SECONDS} 秒將取前 ${MAX_VIDEO_EXPORT_SECONDS} 秒`
                          : ""}
                      </p>
                    )}

                    {videoExporting && (
                      <div className="space-y-1.5 rounded-lg border border-brand/40 bg-card p-2.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-brand">正在本機合成疊加影片…</span>
                          <span className="tabular-nums text-ink">{videoProgress}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-sub">
                          <div
                            className="h-full rounded-full bg-brand transition-all duration-150"
                            style={{ width: `${Math.max(3, videoProgress)}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleCancelVideoExport}
                          className="text-xs font-bold text-muted underline hover:text-ink"
                        >
                          取消匯出
                        </button>
                      </div>
                    )}

                    {!canExportVideo && (
                      <p className="rounded-lg border border-warn/40 bg-warn/15 px-2.5 py-1.5 text-[11px] text-warn">
                        目前瀏覽器不支援影片合成，建議先匯出透明貼紙 PNG 再貼到限動影片。
                      </p>
                    )}

                    <p className="text-[11px] leading-relaxed text-muted">
                      影片完全在你的裝置端合成（最長 {MAX_VIDEO_EXPORT_SECONDS} 秒、9:16 並盡量保留原音），絕不上傳伺服器。也可以先切回「照片 / 背景」匯出透明貼紙 PNG，直接在 IG 限動裡貼到影片上，更輕量快速。
                    </p>
                  </>
                )}

                {mediaError && (
                  <p className="rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger" role="alert">
                    {mediaError}
                  </p>
                )}
              </div>

              {/* 4. 顯示數據開關 */}
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold text-ink">顯示數據項目</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {dataToggles.map((item) => {
                    const checked = Boolean(options[item.key]) && item.available;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        disabled={!item.available}
                        onClick={() => toggle(item.key)}
                        className={`flex min-h-12 flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition disabled:opacity-40 ${
                          checked
                            ? item.highlight
                              ? "border-brand bg-brand-soft text-ink"
                              : "border-brand/55 bg-sub text-ink"
                            : "border-line bg-bg text-muted hover:border-brand/40 hover:text-ink"
                        }`}
                      >
                        <span className="flex w-full items-center justify-between gap-1 text-xs font-extrabold">
                          <span className="truncate">{item.label}</span>
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-black ${
                              checked
                                ? "bg-brand text-[var(--rb-ink-on-brand)]"
                                : "border border-line bg-card text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            ✓
                          </span>
                        </span>
                        <span className="mt-0.5 w-full truncate text-[10.5px] tabular-nums text-muted">
                          {item.detail}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {shareHint && (
                <p className="rounded-lg border border-brand/35 bg-brand-soft px-3 py-2 text-xs font-semibold text-ink" role="status">
                  {shareHint}
                </p>
              )}
            </div>
          </>
        )}

        {/* 底部常駐操作列 */}
        {card && (
          <div className="border-t border-line bg-card px-4 pb-[calc(12px+var(--rb-safe-bottom))] pt-2.5">
            {mediaMode === "photo" ? (
              <>
                <div className="flex gap-2">
                  <Btn
                    type="button"
                    onClick={handleSharePhoto}
                    disabled={!previewUrl}
                    className="min-h-11 flex-1 text-sm font-extrabold"
                  >
                    分享到限動 / App
                  </Btn>
                  <Btn
                    type="button"
                    variant="ghost"
                    onClick={handleDownloadPhoto}
                    disabled={!previewUrl}
                    className="min-h-11 shrink-0 px-4 text-sm font-bold"
                  >
                    下載 PNG
                  </Btn>
                </div>
                {isIos && (
                  <p className="mt-1.5 text-center text-[11px] text-muted">
                    iPhone 也可直接長按上方圖片儲存到「照片」
                  </p>
                )}
              </>
            ) : exportedVideo ? (
              <div className="flex gap-2">
                <Btn
                  type="button"
                  onClick={handleShareVideo}
                  className="min-h-11 flex-1 text-sm font-extrabold"
                >
                  分享影片到限動 / App
                </Btn>
                <Btn
                  type="button"
                  variant="ghost"
                  onClick={handleDownloadVideo}
                  className="min-h-11 shrink-0 px-4 text-sm font-bold"
                >
                  下載 {exportedVideo.ext.toUpperCase()}
                </Btn>
              </div>
            ) : (
              <div className="flex gap-2">
                <Btn
                  type="button"
                  onClick={() => void handleExportVideo()}
                  disabled={!videoSource || videoExporting || !canExportVideo}
                  className="min-h-11 flex-1 text-sm font-extrabold"
                >
                  {videoExporting
                    ? `匯出中 ${videoProgress}%…`
                    : videoSource
                      ? "匯出疊加影片"
                      : "請先從上方選擇影片"}
                </Btn>
                {videoExporting && (
                  <Btn
                    type="button"
                    variant="ghost"
                    onClick={handleCancelVideoExport}
                    className="min-h-11 shrink-0 px-4 text-sm font-bold"
                  >
                    取消
                  </Btn>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
