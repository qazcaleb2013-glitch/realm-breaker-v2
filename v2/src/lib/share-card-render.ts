import {
  activeVolumeStats,
  formatBestSet,
  formatDurationSeconds,
  formatE1rm,
  formatPrList,
  formatSessionRpe,
  formatShareDate,
  formatTonnageKg,
  formatVsLastWeek,
  tonnageHeadingLabel,
  type ShareCardBgPreset,
  type ShareCardData,
  type ShareCardOptions,
  type ShareCardWeekComparison,
} from "@/lib/share-card";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;

const BRAND_ORANGE = "#ff5a1f";
const BRAND_ORANGE_BRIGHT = "#ff7846";
const POSITIVE_GREEN = "#4ade80";
const DARK_INK = "#0a0a0b";
const FONT_SANS = '"Noto Sans TC", "Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif';
const FONT_MONO = 'ui-monospace, "SF Mono", "Noto Sans Mono CJK TC", Menlo, monospace';

export type PhotoSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export interface RenderShareCardInput {
  canvas: HTMLCanvasElement;
  card: ShareCardData;
  options: ShareCardOptions;
  photo?: PhotoSource | null;
  logo?: HTMLImageElement | ImageBitmap | null;
  /** 影片疊加模式：維持透明底讓影片透出，同時保留淡暗色漸層與版型半透明底確保清晰 */
  videoOverlay?: boolean;
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null;

/** 載入官方 Realm Breaker 向量 SVG 標誌（/rb-logo.svg），透明無黑邊，支援任意換色。 */
export function loadBrandLogo(): Promise<HTMLImageElement | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!cachedLogoPromise) {
    cachedLogoPromise = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "/rb-logo.svg";
    });
  }
  return cachedLogoPromise;
}

function sourceDimensions(src: PhotoSource): { width: number; height: number } {
  if ("naturalWidth" in src && src.naturalWidth > 0) {
    return { width: src.naturalWidth, height: src.naturalHeight };
  }
  return { width: src.width, height: src.height };
}

function fontSpec(weight: number, sizePx: number, family = FONT_SANS): string {
  return `normal ${weight} ${Math.round(sizePx)}px ${family}`;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  minSize: number,
  maxWidth: number,
  family = FONT_SANS,
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = fontSpec(weight, size, family);
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTextShadowed(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: {
    color?: string;
    align?: CanvasTextAlign;
    baseline?: CanvasTextBaseline;
    shadowBlur?: number;
    shadowAlpha?: number;
    shadowOffsetY?: number;
  } = {},
) {
  ctx.save();
  ctx.fillStyle = opts.color ?? "#ffffff";
  ctx.textAlign = opts.align ?? "center";
  ctx.textBaseline = opts.baseline ?? "alphabetic";
  const alpha = opts.shadowAlpha ?? 0.55;
  if (alpha > 0) {
    ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
    ctx.shadowBlur = opts.shadowBlur ?? 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = opts.shadowOffsetY ?? 4;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * 繪製官方 Realm Breaker 向量標誌（四角星加軌道環，長直線分開 REALM 與 BREAKER）。
 * 以 2 倍超取樣離屏畫布 source-in 進行無鋸齒純色染色，確保各背景與透明貼紙清晰無黑邊。
 */
export function drawOfficialLogo(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
  opts: {
    x: number;
    y: number;
    height: number;
    align?: "center" | "left" | "right";
    color?: string;
    shadow?: boolean;
  },
): { x: number; y: number; width: number; height: number; bottomY: number } {
  const align = opts.align ?? "center";
  const color = opts.color ?? "#ffffff";
  const drawH = Math.round(opts.height);

  if (logo) {
    const { width: sw, height: sh } = sourceDimensions(logo);
    if (sw > 0 && sh > 0) {
      const drawW = Math.round((sw / sh) * drawH);
      const drawX =
        align === "center"
          ? Math.round(opts.x - drawW / 2)
          : align === "right"
            ? Math.round(opts.x - drawW)
            : Math.round(opts.x);
      const drawY = Math.round(opts.y);

      const scale = 2;
      const off = document.createElement("canvas");
      off.width = Math.max(2, drawW * scale);
      off.height = Math.max(2, drawH * scale);
      const g = off.getContext("2d");
      if (g) {
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.drawImage(logo, 0, 0, off.width, off.height);
        if (color.toLowerCase() !== "#ffffff" && color.toLowerCase() !== "white") {
          g.globalCompositeOperation = "source-in";
          g.fillStyle = color;
          g.fillRect(0, 0, off.width, off.height);
        }

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        if (opts.shadow) {
          ctx.shadowColor = "rgba(0, 0, 0, 0.54)";
          ctx.shadowBlur = 18;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 4;
        }
        ctx.drawImage(off, drawX, drawY, drawW, drawH);
        ctx.restore();
      }
      return { x: drawX, y: drawY, width: drawW, height: drawH, bottomY: drawY + drawH };
    }
  }

  // 極端離線備援向量標誌
  const drawW = Math.round(drawH * 0.79);
  const drawX =
    align === "center"
      ? Math.round(opts.x - drawW / 2)
      : align === "right"
        ? Math.round(opts.x - drawW)
        : Math.round(opts.x);
  const cx = drawX + drawW / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (opts.shadow) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
  }
  ctx.beginPath();
  ctx.moveTo(cx, opts.y);
  ctx.lineTo(cx + drawW * 0.06, opts.y + drawH * 0.3);
  ctx.lineTo(cx + drawW * 0.38, opts.y + drawH * 0.34);
  ctx.lineTo(cx + drawW * 0.06, opts.y + drawH * 0.38);
  ctx.lineTo(cx, opts.y + drawH);
  ctx.lineTo(cx - drawW * 0.06, opts.y + drawH * 0.38);
  ctx.lineTo(cx - drawW * 0.38, opts.y + drawH * 0.34);
  ctx.lineTo(cx - drawW * 0.06, opts.y + drawH * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = Math.max(2, drawH * 0.025);
  ctx.beginPath();
  ctx.ellipse(cx, opts.y + drawH * 0.42, drawW * 0.46, drawH * 0.14, -0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = fontSpec(900, Math.max(12, drawH * 0.1));
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  ctx.fillText("REALM", cx - drawW * 0.07, opts.y + drawH * 0.74);
  ctx.textAlign = "left";
  ctx.fillText("BREAKER", cx + drawW * 0.07, opts.y + drawH * 0.74);
  ctx.restore();
  return { x: drawX, y: Math.round(opts.y), width: drawW, height: drawH, bottomY: Math.round(opts.y + drawH) };
}

/** 繪製淡暗色漸層保護層（照片與影片背景共用，確保白字與官方標誌清楚）。 */
function drawReadabilityScrim(
  ctx: CanvasRenderingContext2D,
  layout: ShareCardOptions["layout"],
  isVideoOverlay = false,
) {
  const grad = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  const k = isVideoOverlay ? 0.78 : 1;
  if (layout === "minimal-bar" || layout === "corner-minimal") {
    grad.addColorStop(0, `rgba(8, 8, 10, ${0.46 * k})`);
    grad.addColorStop(0.22, `rgba(8, 8, 10, ${0.06 * k})`);
    grad.addColorStop(0.52, `rgba(8, 8, 10, ${0.08 * k})`);
    grad.addColorStop(0.74, `rgba(8, 8, 10, ${0.64 * k})`);
    grad.addColorStop(1, `rgba(8, 8, 10, ${0.86 * k})`);
  } else if (layout === "big-number" || layout === "split-poster" || layout === "bold-orange") {
    grad.addColorStop(0, `rgba(8, 8, 10, ${0.54 * k})`);
    grad.addColorStop(0.38, `rgba(8, 8, 10, ${0.38 * k})`);
    grad.addColorStop(0.74, `rgba(8, 8, 10, ${0.54 * k})`);
    grad.addColorStop(1, `rgba(8, 8, 10, ${0.78 * k})`);
  } else {
    grad.addColorStop(0, `rgba(8, 8, 10, ${0.48 * k})`);
    grad.addColorStop(0.26, `rgba(8, 8, 10, ${0.22 * k})`);
    grad.addColorStop(0.54, `rgba(8, 8, 10, ${0.3 * k})`);
    grad.addColorStop(0.82, `rgba(8, 8, 10, ${0.48 * k})`);
    grad.addColorStop(1, `rgba(8, 8, 10, ${0.7 * k})`);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
}

/** 繪製 cover 裁切的滿版照片背景。 */
function drawPhotoBackground(
  ctx: CanvasRenderingContext2D,
  photo: PhotoSource,
  layout: ShareCardOptions["layout"],
) {
  const { width: sw, height: sh } = sourceDimensions(photo);
  if (sw <= 0 || sh <= 0) return;

  const targetRatio = SHARE_CARD_WIDTH / SHARE_CARD_HEIGHT;
  const srcRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;

  if (srcRatio > targetRatio) {
    cropW = sh * targetRatio;
    sx = (sw - cropW) / 2;
  } else {
    cropH = sw / targetRatio;
    sy = (sh - cropH) / 2;
  }

  ctx.drawImage(photo, sx, sy, cropW, cropH, 0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  drawReadabilityScrim(ctx, layout, false);
}

/** 繪製內建深色鐵器儀表風背景（無照片時使用）。 */
function drawPresetBackground(ctx: CanvasRenderingContext2D, preset: ShareCardBgPreset) {
  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;

  if (preset === "brand-pattern") {
    const base = ctx.createLinearGradient(0, 0, W, H);
    base.addColorStop(0, "#0b0b0e");
    base.addColorStop(0.55, "#111116");
    base.addColorStop(1, "#09090b");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.032)";
    ctx.lineWidth = 2;
    for (let i = -H; i < W + H; i += 68) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - H * 0.45, H);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255, 90, 31, 0.085)";
    ctx.lineWidth = 3;
    for (const r of [240, 360, 480]) {
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.47, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255, 90, 31, 0.35)";
    ctx.lineWidth = 3;
    const m = 48;
    const len = 44;
    const corners: [number, number, number, number][] = [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * len, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * len);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (preset === "ember-slate") {
    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, "#090d16");
    base.addColorStop(0.5, "#11141c");
    base.addColorStop(1, "#09090b");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    const glow1 = ctx.createRadialGradient(W * 0.85, H * 0.14, 30, W * 0.85, H * 0.14, 720);
    glow1.addColorStop(0, "rgba(255, 90, 31, 0.28)");
    glow1.addColorStop(0.55, "rgba(255, 90, 31, 0.08)");
    glow1.addColorStop(1, "rgba(255, 90, 31, 0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(W * 0.15, H * 0.84, 20, W * 0.15, H * 0.84, 640);
    glow2.addColorStop(0, "rgba(255, 90, 31, 0.18)");
    glow2.addColorStop(1, "rgba(255, 90, 31, 0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1.5;
    for (let y = 120; y < H; y += 120) {
      ctx.beginPath();
      ctx.moveTo(56, y);
      ctx.lineTo(W - 56, y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // dark-forge（預設：精準鐵器深黑）
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#0a0a0c");
  base.addColorStop(0.48, "#121216");
  base.addColorStop(1, "#08080a");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, H * 0.44, 40, W * 0.5, H * 0.44, 760);
  glow.addColorStop(0, "rgba(255, 90, 31, 0.14)");
  glow.addColorStop(0.6, "rgba(255, 90, 31, 0.04)");
  glow.addColorStop(1, "rgba(255, 90, 31, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  for (let y = 96; y < H; y += 72) {
    for (let x = 72; x < W; x += 72) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.restore();
}

/** 正面對稱橘色線條槓鈴（以離屏 destination-out 處理鏤空遮擋）。 */
export function drawOrangeBarbell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1,
) {
  const offW = 880;
  const offH = 360;
  const off = document.createElement("canvas");
  off.width = offW;
  off.height = offH;
  const g = off.getContext("2d");
  if (!g) return;

  const ox = offW / 2;
  const oy = offH / 2;

  const drawRingPlate = (
    x: number,
    rx: number,
    ry: number,
    lineWidth: number,
    innerStyle: "none" | "hub" | "collar-hub",
  ) => {
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000000";
    g.beginPath();
    g.ellipse(x, oy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.save();
    g.strokeStyle = BRAND_ORANGE;
    g.lineWidth = lineWidth;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.ellipse(x, oy, rx, ry, 0, 0, Math.PI * 2);
    g.stroke();

    if (innerStyle === "hub" || innerStyle === "collar-hub") {
      g.lineWidth = lineWidth * 0.82;
      g.beginPath();
      g.ellipse(x, oy, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
      g.stroke();
    }
    if (innerStyle === "collar-hub") {
      g.lineWidth = lineWidth * 0.72;
      g.beginPath();
      g.ellipse(x, oy, rx * 0.28, ry * 0.28, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  };

  const drawHorizontalTube = (
    x1: number,
    x2: number,
    halfH: number,
    lineWidth: number,
    cap: "left" | "right" | "none",
  ) => {
    const left = Math.min(x1, x2);
    const width = Math.abs(x2 - x1);

    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000000";
    g.fillRect(left, oy - halfH, width, halfH * 2);
    if (cap === "right") {
      g.beginPath();
      g.ellipse(x2, oy, halfH * 0.45, halfH, 0, 0, Math.PI * 2);
      g.fill();
    } else if (cap === "left") {
      g.beginPath();
      g.ellipse(x1, oy, halfH * 0.45, halfH, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    g.save();
    g.strokeStyle = BRAND_ORANGE;
    g.lineWidth = lineWidth;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(x1, oy - halfH);
    g.lineTo(x2, oy - halfH);
    g.moveTo(x1, oy + halfH);
    g.lineTo(x2, oy + halfH);
    g.stroke();

    if (cap === "right") {
      g.beginPath();
      g.ellipse(x2, oy, halfH * 0.45, halfH, 0, 0, Math.PI * 2);
      g.stroke();
    } else if (cap === "left") {
      g.beginPath();
      g.ellipse(x1, oy, halfH * 0.45, halfH, 0, Math.PI * 0.5, Math.PI * 1.5);
      g.stroke();
    }
    g.restore();
  };

  drawHorizontalTube(ox - 344, ox - 266, 15, 8.5, "left");
  drawRingPlate(ox - 262, 54, 118, 9, "none");
  drawRingPlate(ox - 224, 54, 118, 9, "none");
  drawRingPlate(ox - 186, 54, 118, 9.5, "collar-hub");
  drawHorizontalTube(ox - 186, ox - 154, 21, 8.5, "right");
  drawHorizontalTube(ox - 154, ox + 154, 12, 9, "none");
  drawRingPlate(ox + 186, 54, 118, 9, "none");
  drawRingPlate(ox + 224, 54, 118, 9, "none");
  drawRingPlate(ox + 262, 54, 118, 9.5, "collar-hub");
  drawHorizontalTube(ox + 262, ox + 292, 22, 8.5, "right");
  drawHorizontalTube(ox + 290, ox + 344, 15, 8.5, "right");

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 5;
  const dw = offW * scale;
  const dh = offH * scale;
  ctx.drawImage(off, cx - dw / 2, cy - dh / 2, dw, dh);
  ctx.restore();
}

interface ExtraItem {
  label: string;
  value: string;
}

function collectExtras(card: ShareCardData, options: ShareCardOptions): ExtraItem[] {
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const items: ExtraItem[] = [];

  if (options.showBestSet) {
    const bestText = formatBestSet(card.bestMainSet);
    if (bestText) items.push({ label: "主項最佳組", value: bestText });
  }
  if (options.showE1rm) {
    const e1rmText = formatE1rm(card.estimatedE1rmKg);
    if (e1rmText) {
      const label = card.estimatedE1rmExercise ? `估計 e1RM (${card.estimatedE1rmExercise})` : "估計 e1RM";
      items.push({ label, value: e1rmText });
    }
  }
  if (options.showSetsReps && vol.sets > 0) {
    const label = options.volumeScope === "main" ? "主項組數 / 次數" : "總組數 / 次數";
    items.push({ label, value: `${vol.sets} 組 · ${vol.reps} 下` });
  }
  if (options.showSessionRpe) {
    const rpeText = formatSessionRpe(card.sessionRpe);
    if (rpeText) items.push({ label: "單次疲勞度", value: rpeText });
  }
  if (options.showDuration) {
    const durText = formatDurationSeconds(card.durationSeconds);
    if (durText) items.push({ label: "執行時間", value: durText });
  }
  return items;
}

function buildMetaLine(card: ShareCardData, options: ShareCardOptions): string {
  const parts: string[] = [];
  if (options.showDate && card.date) parts.push(formatShareDate(card.date));
  if (options.showDayName && card.dayName) parts.push(card.dayName);
  if (options.showStudentName && card.studentName) parts.push(card.studentName);
  return parts.join("  ·  ");
}

function activeVsLastWeekText(card: ShareCardData, options: ShareCardOptions): { text: string; comp: ShareCardWeekComparison } | null {
  if (!options.showVsLastWeek) return null;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const text = formatVsLastWeek(vol.vsLastWeek, options.volumeScope);
  if (!text || !vol.vsLastWeek) return null;
  return { text, comp: vol.vsLastWeek };
}

function activePrLines(card: ShareCardData, options: ShareCardOptions, maxVisible = 3): string[] {
  if (!options.showPrList || card.prItems.length === 0) return [];
  const { lines, overflowLabel } = formatPrList(card.prItems, maxVisible);
  if (overflowLabel) return [...lines, overflowLabel];
  return lines;
}

/** 繪製「比上週 +12%」／「主項比上週 -5%」高對比膠囊標籤。 */
function drawDeltaPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  deltaPct: number,
  opts: {
    align?: "center" | "left" | "right";
    fontSize?: number;
    height?: number;
    transparent?: boolean;
    onOrangeBanner?: boolean;
  } = {},
) {
  const align = opts.align ?? "center";
  const fontSize = opts.fontSize ?? 28;
  const pillH = opts.height ?? 52;
  const isPositive = deltaPct > 0;
  const isNegative = deltaPct < 0;

  ctx.save();
  ctx.font = fontSpec(900, fontSize);
  const textW = ctx.measureText(text).width;
  const padX = 24;
  const pillW = textW + padX * 2;
  const left = align === "center" ? x - pillW / 2 : align === "right" ? x - pillW : x;
  const top = y - pillH / 2;

  if (opts.onOrangeBanner) {
    ctx.fillStyle = DARK_INK;
    roundRectPath(ctx, left, top, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = isPositive ? POSITIVE_GREEN : "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, left + pillW / 2, y + 1);
    ctx.restore();
    return { left, top, width: pillW, height: pillH, bottomY: top + pillH };
  }

  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;

  if (!opts.transparent) {
    ctx.fillStyle = isPositive ? "rgba(21, 128, 61, 0.28)" : "rgba(18, 18, 24, 0.72)";
    ctx.strokeStyle = isPositive
      ? "rgba(74, 222, 128, 0.75)"
      : isNegative
        ? "rgba(255, 255, 255, 0.32)"
        : "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, left, top, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = isPositive ? POSITIVE_GREEN : "rgba(255, 255, 255, 0.65)";
    ctx.lineWidth = 3;
    roundRectPath(ctx, left, top, pillW, pillH, pillH / 2);
    ctx.stroke();
  }

  ctx.fillStyle = isPositive ? POSITIVE_GREEN : "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + pillW / 2, y + 1);
  ctx.restore();
  return { left, top, width: pillW, height: pillH, bottomY: top + pillH };
}

/**
 * 繪製「本次突破 PR 清單」區塊（支援多筆與「等 N 項」優雅截斷，絕不重複印兩次 PR）。
 * 回傳此區塊佔用的實際底部 Y 座標。
 */
function drawPrListBlock(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  opts: {
    x: number;
    y: number;
    width: number;
    align?: "center" | "left";
    transparent: boolean;
    compact?: boolean;
    noCard?: boolean;
  },
): number {
  if (lines.length === 0) return opts.y;
  const align = opts.align ?? "center";
  const compact = Boolean(opts.compact);
  const rowH = compact ? 42 : 48;
  const headerH = compact ? 36 : 42;
  const padY = compact ? 18 : 22;
  const padX = compact ? 24 : 30;
  const boxH = padY * 2 + headerH + lines.length * rowH;

  if (!opts.noCard) {
    if (!opts.transparent) {
      ctx.save();
      ctx.fillStyle = "rgba(14, 14, 18, 0.72)";
      ctx.strokeStyle = "rgba(255, 90, 31, 0.55)";
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, opts.x, opts.y, opts.width, boxH, 22);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 90, 31, 0.85)";
      ctx.lineWidth = 3;
      roundRectPath(ctx, opts.x, opts.y, opts.width, boxH, 22);
      ctx.stroke();
      ctx.restore();
    }
  }

  const anchorX = align === "center" ? opts.x + opts.width / 2 : opts.x + (opts.noCard ? 0 : padX);
  const maxTextW = opts.width - (opts.noCard ? 0 : padX * 2);

  // 小標題
  const titleY = opts.y + padY + 22;
  ctx.font = fontSpec(900, compact ? 22 : 24);
  drawTextShadowed(ctx, "突破紀錄", anchorX, titleY, {
    align,
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
    shadowOffsetY: 2,
  });

  // 逐條列出 PR 項目（最後若為「等 N 項」則以柔和次色顯示）
  let rowY = opts.y + padY + headerH + Math.round(rowH * 0.72);
  for (const line of lines) {
    const isOverflow = line.startsWith("等 ");
    const baseSize = isOverflow ? (compact ? 24 : 26) : compact ? 29 : 33;
    const fSize = fitFontSize(ctx, line, isOverflow ? 700 : 900, baseSize, 20, maxTextW);
    ctx.font = fontSpec(isOverflow ? 700 : 900, fSize);
    drawTextShadowed(ctx, truncateText(ctx, line, maxTextW), anchorX, rowY, {
      align,
      color: isOverflow ? "rgba(255, 255, 255, 0.76)" : "#ffffff",
      shadowBlur: 14,
      shadowOffsetY: 3,
    });
    rowY += rowH;
  }

  return opts.y + boxH;
}

/** 通用 1 至 4 格選配數據網格（嚴格控制在安全底部範圍內）。 */
function drawExtrasGrid(
  ctx: CanvasRenderingContext2D,
  extras: ExtraItem[],
  opts: {
    x: number;
    y: number;
    width: number;
    maxBottomY?: number;
    cellH?: number;
    gapX?: number;
    gapY?: number;
    transparent: boolean;
    align?: "center" | "left";
    cardFill?: string;
    cardStroke?: string;
    labelColor?: string;
    topAccentBar?: boolean;
  },
): number {
  if (extras.length === 0) return opts.y;
  const maxBottom = opts.maxBottomY ?? 1765;
  const availH = maxBottom - opts.y;
  if (availH < 88) return opts.y;

  const list = extras.slice(0, 4);
  const cols = list.length === 1 ? 1 : 2;
  const rows = Math.ceil(list.length / cols);
  const gapX = opts.gapX ?? 20;
  const gapY = opts.gapY ?? 18;
  const rawCellH = opts.cellH ?? 112;
  const cellH = Math.max(88, Math.min(rawCellH, Math.floor((availH - gapY * (rows - 1)) / rows)));
  const cellW = cols === 1 ? opts.width : (opts.width - gapX) / 2;
  const align = opts.align ?? "center";

  list.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const isLoneLast = cols === 2 && idx === list.length - 1 && list.length % 2 === 1;
    const cx = isLoneLast ? opts.x : opts.x + col * (cellW + gapX);
    const cw = isLoneLast ? opts.width : cellW;
    const cy = opts.y + row * (cellH + gapY);

    if (!opts.transparent) {
      ctx.save();
      ctx.fillStyle = opts.cardFill ?? "rgba(12, 12, 16, 0.68)";
      ctx.strokeStyle = opts.cardStroke ?? "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 2;
      roundRectPath(ctx, cx, cy, cw, cellH, 20);
      ctx.fill();
      ctx.stroke();
      if (opts.topAccentBar) {
        ctx.fillStyle = BRAND_ORANGE;
        roundRectPath(ctx, cx + 22, cy, 56, 5, 3);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = BRAND_ORANGE;
      if (align === "center") {
        roundRectPath(ctx, cx + cw / 2 - 22, cy + 6, 44, 4, 2);
      } else {
        roundRectPath(ctx, cx, cy + 12, 6, cellH - 24, 3);
      }
      ctx.fill();
      ctx.restore();
    }

    const tx = align === "center" ? cx + cw / 2 : cx + 24;
    const maxTextW = cw - (align === "center" ? 32 : 44);

    ctx.font = fontSpec(700, cellH < 100 ? 21 : 23);
    drawTextShadowed(ctx, truncateText(ctx, item.label, maxTextW), tx, cy + Math.round(cellH * 0.36), {
      align,
      color: opts.labelColor ?? BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
      shadowOffsetY: 2,
    });

    const valSize = fitFontSize(ctx, item.value, 900, cellH < 100 ? 32 : 38, 22, maxTextW);
    ctx.font = fontSpec(900, valSize);
    drawTextShadowed(ctx, truncateText(ctx, item.value, maxTextW), tx, cy + Math.round(cellH * 0.78), {
      align,
      color: "#ffffff",
      shadowBlur: 14,
      shadowOffsetY: 3,
    });
  });

  return opts.y + rows * cellH + (rows - 1) * gapY;
}

/** 版型 1：經典槓鈴（置中官方標誌、大字總噸位、比上週標籤、正面橘色槓鈴、PR 清單與選配數據）。 */
function renderClassicLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);

  // 1. 頂部置中官方標誌
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: cx,
    y: 86,
    height: 268,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  let cursorY = logoBox.bottomY + 34;
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 30, 22, 900);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, metaLine, cx, cursorY, { color: "rgba(255, 255, 255, 0.88)", shadowBlur: 12 });
    cursorY += 54;
  } else {
    cursorY += 20;
  }

  // 依下方是否有 PR 清單與多格數據自動微調中段位置，確保無空洞也不擠壓
  const hasLowerContent = prLines.length > 0 || extras.length > 0;
  const heroStartY = Math.max(cursorY + (hasLowerContent ? 34 : 110), hasLowerContent ? 492 : 590);

  // 2. 主視覺：總噸位（或主項總噸位）
  ctx.font = fontSpec(800, 44);
  drawTextShadowed(ctx, heading, cx, heroStartY, { color: "rgba(255, 255, 255, 0.94)", shadowBlur: 14 });

  const tonnageSize = fitFontSize(ctx, tonnageText, 900, 128, 76, 940);
  ctx.font = fontSpec(900, tonnageSize);
  drawTextShadowed(ctx, tonnageText, cx, heroStartY + 128, {
    color: "#ffffff",
    shadowBlur: 24,
    shadowAlpha: 0.65,
    shadowOffsetY: 6,
  });

  let afterHeroY = heroStartY + 162;
  if (vs) {
    const pill = drawDeltaPill(ctx, cx, afterHeroY + 26, vs.text, vs.comp.deltaPct, {
      align: "center",
      fontSize: 28,
      height: 52,
      transparent: options.transparent,
    });
    afterHeroY = pill.bottomY + 20;
  }

  // 3. 中央正面對稱橘色線條槓鈴
  const barbellY = afterHeroY + 148;
  drawOrangeBarbell(ctx, cx, barbellY, 0.94);

  // 4. 下半段：PR 清單＋選配數據（由上而下動態排版，絕不重疊）
  let lowerY = barbellY + 164;
  if (prLines.length > 0) {
    lowerY = drawPrListBlock(ctx, prLines, {
      x: 80,
      y: lowerY,
      width: 920,
      align: "center",
      transparent: options.transparent,
      compact: extras.length > 2,
    });
    lowerY += 22;
  }
  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: 80,
      y: lowerY,
      width: 920,
      maxBottomY: 1765,
      cellH: 112,
      transparent: options.transparent,
      align: "center",
    });
  }
}

/** 版型 2：極簡底列（上方大片留白展現照片，左上方清楚呈現官方標誌，底部精準數據與 PR 列）。 */
function renderMinimalBarLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);

  // 頂部左側官方標誌＋右側比上週標籤
  drawOfficialLogo(ctx, logo, {
    x: padX,
    y: 96,
    height: 248,
    align: "left",
    color: "#ffffff",
    shadow: true,
  });
  if (vs) {
    drawDeltaPill(ctx, SHARE_CARD_WIDTH - padX, 174, vs.text, vs.comp.deltaPct, {
      align: "right",
      fontSize: 26,
      height: 50,
      transparent: options.transparent,
    });
  }

  // 計算底部資訊列高度，自下往上定位（永遠保留上方照片留白且絕不超出底部）
  const hasMeta = Boolean(metaLine);
  const hasPr = prLines.length > 0;
  const hasExtras = extras.length > 0;
  const extraRows = hasExtras ? Math.ceil(Math.min(extras.length, 4) / (extras.length === 1 ? 1 : 2)) : 0;

  const metaH = hasMeta ? 50 : 0;
  const heroH = 128;
  const prH = hasPr ? 38 + prLines.length * 40 + 24 : 0;
  const extraH = hasExtras ? 24 + extraRows * 92 : 0;
  const barH = 44 + metaH + heroH + prH + extraH + 28;
  const barY = 1768 - barH;

  if (!options.transparent) {
    ctx.save();
    ctx.fillStyle = "rgba(10, 10, 13, 0.82)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, padX - 18, barY, contentW + 36, barH, 28);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX + 12, barY + (options.transparent ? 4 : 0), 116, 6, 3);
  ctx.fill();
  ctx.restore();

  let curY = barY + 54;
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 27, 20, contentW - 24);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, truncateText(ctx, metaLine, contentW - 24), padX + 12, curY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.84)",
      shadowBlur: 10,
    });
    curY += 50;
  }

  // 核心主視覺：總噸位（全寬大字，右側可搭配組數/次數或純淨留白）
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, heading, padX + 12, curY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 86, 54, contentW - 24);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, padX + 12, curY + 86, { align: "left", color: "#ffffff", shadowBlur: 18 });
  curY += heroH;

  // PR 清單區
  if (hasPr) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX + 12, curY - 10);
    ctx.lineTo(SHARE_CARD_WIDTH - padX - 12, curY - 10);
    ctx.stroke();
    ctx.restore();

    ctx.font = fontSpec(900, 22);
    drawTextShadowed(ctx, "突破紀錄", padX + 12, curY + 24, {
      align: "left",
      color: BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
    });
    let py = curY + 62;
    for (const line of prLines) {
      const isOverflow = line.startsWith("等 ");
      const fSize = fitFontSize(ctx, line, isOverflow ? 700 : 800, isOverflow ? 23 : 28, 20, contentW - 24);
      ctx.font = fontSpec(isOverflow ? 700 : 800, fSize);
      drawTextShadowed(ctx, truncateText(ctx, line, contentW - 24), padX + 12, py, {
        align: "left",
        color: isOverflow ? "rgba(255, 255, 255, 0.74)" : "#ffffff",
        shadowBlur: 12,
      });
      py += 40;
    }
    curY += prH;
  }

  // 額外選配數據列
  if (hasExtras) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX + 12, curY - 4);
    ctx.lineTo(SHARE_CARD_WIDTH - padX - 12, curY - 4);
    ctx.stroke();
    ctx.restore();

    const list = extras.slice(0, 4);
    const cols = list.length === 1 ? 1 : 2;
    const gapX = 28;
    const slotW = cols === 1 ? contentW - 24 : (contentW - 24 - gapX) / 2;
    const baseRowY = curY + 34;

    list.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const sx = padX + 12 + col * (slotW + gapX);
      const sy = baseRowY + row * 92;

      ctx.font = fontSpec(700, 22);
      drawTextShadowed(ctx, truncateText(ctx, item.label, slotW - 8), sx, sy, {
        align: "left",
        color: "rgba(255, 255, 255, 0.68)",
        shadowBlur: 8,
      });
      const vSize = fitFontSize(ctx, item.value, 800, 34, 22, slotW - 8);
      ctx.font = fontSpec(800, vSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, slotW - 8), sx, sy + 42, {
        align: "left",
        color: "#ffffff",
        shadowBlur: 12,
      });
    });
  }
}

/** 版型 3：海報大字（超大等寬總噸位＋清晰官方標誌＋比上週標籤＋PR 清單＋儀表數據格）。 */
function renderBigNumberLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 76;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageDigits = Math.max(0, Math.round(vol.tonnageKg)).toLocaleString("en-US");
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);

  // 1. 頂部列：左側大尺寸官方標誌、右側日期與訓練日資訊
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: padX,
    y: 94,
    height: 248,
    align: "left",
    color: "#ffffff",
    shadow: true,
  });

  let rightY = 152;
  if (options.showDate && card.date) {
    ctx.font = fontSpec(800, 28);
    drawTextShadowed(ctx, formatShareDate(card.date), SHARE_CARD_WIDTH - padX, rightY, {
      align: "right",
      color: "rgba(255, 255, 255, 0.82)",
      shadowBlur: 10,
    });
    rightY += 48;
  }
  const subParts: string[] = [];
  if (options.showDayName && card.dayName) subParts.push(card.dayName);
  if (options.showStudentName && card.studentName) subParts.push(card.studentName);
  if (subParts.length > 0) {
    const titleStr = subParts.join(" · ");
    const tSize = fitFontSize(ctx, titleStr, 800, 38, 24, contentW - logoBox.width - 36);
    ctx.font = fontSpec(800, tSize);
    drawTextShadowed(ctx, truncateText(ctx, titleStr, contentW - logoBox.width - 36), SHARE_CARD_WIDTH - padX, rightY, {
      align: "right",
      color: "#ffffff",
      shadowBlur: 14,
    });
  }

  // 2. 超大總噸位主角區
  const heroTopY = 446;
  ctx.font = fontSpec(800, 36);
  drawTextShadowed(ctx, heading, padX, heroTopY, {
    align: "left",
    color: BRAND_ORANGE,
    shadowBlur: 10,
  });

  const bigNumSize = fitFontSize(ctx, tonnageDigits, 900, 220, 130, contentW);
  ctx.font = fontSpec(900, bigNumSize);
  drawTextShadowed(ctx, tonnageDigits, padX - 6, heroTopY + bigNumSize + 10, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 28,
    shadowAlpha: 0.65,
    shadowOffsetY: 8,
  });

  const unitY = heroTopY + bigNumSize + 98;
  ctx.font = fontSpec(800, 52);
  drawTextShadowed(ctx, "公斤", padX, unitY, { align: "left", color: "rgba(255, 255, 255, 0.88)", shadowBlur: 14 });

  if (vs) {
    drawDeltaPill(ctx, SHARE_CARD_WIDTH - padX, unitY - 16, vs.text, vs.comp.deltaPct, {
      align: "right",
      fontSize: 30,
      height: 56,
      transparent: options.transparent,
    });
  }

  const barLineY = unitY + 46;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, barLineY, 176, 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(padX + 192, barLineY + 3, contentW - 192, 2);
  ctx.restore();

  // 3. PR 清單與選配數據（由分隔線往下接續排版，無空洞無重疊）
  let cursorY = barLineY + 48;
  if (prLines.length > 0) {
    cursorY = drawPrListBlock(ctx, prLines, {
      x: padX,
      y: cursorY,
      width: contentW,
      align: "left",
      transparent: options.transparent,
      compact: extras.length > 2,
    });
    cursorY += 26;
  }

  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: padX,
      y: cursorY,
      width: contentW,
      maxBottomY: 1765,
      cellH: 144,
      transparent: options.transparent,
      align: "left",
      cardFill: "rgba(14, 14, 18, 0.72)",
      labelColor: "rgba(255, 255, 255, 0.74)",
    });
  }
}

/** 版型 4：完賽徽章（馬拉松獎牌雙環刻度，圓內以官方標誌、總噸位與比上週平衡配置，PR 清單獨立於圓圈下方留白）。 */
function renderMedalLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);

  const hasLower = prLines.length > 0 || extras.length > 0;
  const heavyLower = prLines.length >= 2 && extras.length > 0;
  const medalY = heavyLower ? 560 : hasLower ? 620 : 790;
  const outerR = heavyLower ? 392 : 412;
  const innerR = outerR - 42;

  ctx.save();
  if (!options.transparent) {
    const disc = ctx.createRadialGradient(cx, medalY - 60, 40, cx, medalY, outerR);
    disc.addColorStop(0, "rgba(24, 24, 30, 0.88)");
    disc.addColorStop(1, "rgba(10, 10, 13, 0.92)");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, medalY, outerR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = BRAND_ORANGE;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, medalY, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, medalY, innerR, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const isMajor = i % 3 === 0;
    const r1 = innerR + 6;
    const r2 = innerR + (isMajor ? 22 : 13);
    ctx.strokeStyle = isMajor ? BRAND_ORANGE : "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, medalY + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang) * r2, medalY + Math.sin(ang) * r2);
    ctx.stroke();
  }
  ctx.restore();

  // 徽章內頂部：官方標誌
  const logoH = heavyLower ? 204 : 220;
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: cx,
    y: medalY - outerR + 72,
    height: logoH,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  // 徽章中央：總噸位（主視覺）
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, heading, cx, logoBox.bottomY + 42, {
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });

  const tSize = fitFontSize(ctx, tonnageText, 900, 100, 62, 660);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, cx, logoBox.bottomY + 138, { color: "#ffffff", shadowBlur: 20 });

  // 徽章內下方：比上週標籤（或優雅的完課小標，確保圓內飽滿平衡）
  const subInsideY = logoBox.bottomY + 196;
  if (vs) {
    drawDeltaPill(ctx, cx, subInsideY, vs.text, vs.comp.deltaPct, {
      align: "center",
      fontSize: 27,
      height: 50,
      transparent: options.transparent,
    });
  } else {
    ctx.font = fontSpec(800, 24, FONT_MONO);
    drawTextShadowed(ctx, "WORKOUT FINISHER", cx, subInsideY + 6, {
      color: "rgba(255, 255, 255, 0.72)",
      shadowBlur: 10,
    });
  }

  // 圓環外下方（留出明確間距，絕不壓住橘色外框）
  let belowY = medalY + outerR + 46;
  if (metaLine) {
    const mSize = fitFontSize(ctx, metaLine, 800, 30, 22, 880);
    ctx.font = fontSpec(800, mSize);
    drawTextShadowed(ctx, metaLine, cx, belowY + 18, { color: "rgba(255, 255, 255, 0.9)", shadowBlur: 12 });
    belowY += 54;
  }

  if (prLines.length > 0) {
    belowY = drawPrListBlock(ctx, prLines, {
      x: 80,
      y: belowY,
      width: 920,
      align: "center",
      transparent: options.transparent,
      compact: true,
    });
    belowY += 22;
  }

  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: 80,
      y: belowY,
      width: 920,
      maxBottomY: 1765,
      cellH: 112,
      transparent: options.transparent,
      align: "center",
    });
  }
}

/** 版型 5：分割數據（瑞士網格／Bento 模組化海報，官方標誌、總噸位、比上週、PR 清單獨立分塊）。 */
function renderSplitPosterLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 68;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const gap = 22;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageDigits = Math.max(0, Math.round(vol.tonnageKg)).toLocaleString("en-US");
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);
  const transparent = options.transparent;

  const drawTile = (x: number, y: number, w: number, h: number, accent = false) => {
    if (!transparent) {
      ctx.save();
      ctx.fillStyle = accent ? "rgba(255, 90, 31, 0.16)" : "rgba(12, 12, 16, 0.72)";
      ctx.strokeStyle = accent ? "rgba(255, 90, 31, 0.7)" : "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, x, y, w, h, 24);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = accent ? BRAND_ORANGE : "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 3;
      roundRectPath(ctx, x, y, w, h, 24);
      ctx.stroke();
      ctx.restore();
    }
  };

  // 1. 頂部左右分割：左區塊放官方標誌、右區塊放日期／訓練日／比上週（或訓練狀態標籤），讓左右視覺飽滿平衡
  const topY = 128;
  const topH = 264;
  const leftTopW = 304;
  const rightTopW = contentW - leftTopW - gap;

  drawTile(padX, topY, leftTopW, topH, false);
  drawOfficialLogo(ctx, logo, {
    x: padX + leftTopW / 2,
    y: topY + 20,
    height: 224,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  const rightX = padX + leftTopW + gap;
  drawTile(rightX, topY, rightTopW, topH, false);
  const rightInnerX = rightX + 34;
  const rightMaxW = rightTopW - 68;

  const topMetaParts: string[] = [];
  if (options.showDate && card.date) topMetaParts.push(formatShareDate(card.date));
  if (options.showStudentName && card.studentName) topMetaParts.push(card.studentName);
  const topMetaLine = topMetaParts.length > 0 ? topMetaParts.join("  ·  ") : "SESSION LOG";

  ctx.font = fontSpec(800, 26, FONT_MONO);
  drawTextShadowed(ctx, truncateText(ctx, topMetaLine, rightMaxW), rightInnerX, topY + 60, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });

  const dayLine = options.showDayName && card.dayName ? card.dayName : "訓練打卡完成";
  const dlSize = fitFontSize(ctx, dayLine, 900, 44, 26, rightMaxW);
  ctx.font = fontSpec(900, dlSize);
  drawTextShadowed(ctx, truncateText(ctx, dayLine, rightMaxW), rightInnerX, topY + 124, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 14,
  });

  // 右區塊下半：優先放「比上週 +X%」膠囊（避免下方重複顯示）；若未開啟比上週則放口徑與完課條，維持視覺完整
  if (vs) {
    drawDeltaPill(ctx, rightInnerX, topY + topH - 58, vs.text, vs.comp.deltaPct, {
      align: "left",
      fontSize: 26,
      height: 50,
      transparent,
    });
  } else {
    ctx.save();
    ctx.fillStyle = BRAND_ORANGE;
    roundRectPath(ctx, rightInnerX, topY + topH - 76, 48, 5, 3);
    ctx.fill();
    ctx.restore();

    const scopeBadge =
      options.volumeScope === "main" ? "主項容量紀錄 · COMPLETED" : "完整訓練紀錄 · COMPLETED";
    ctx.font = fontSpec(800, 22, FONT_MONO);
    drawTextShadowed(ctx, truncateText(ctx, scopeBadge, rightMaxW), rightInnerX, topY + topH - 42, {
      align: "left",
      color: "rgba(255, 255, 255, 0.72)",
      shadowBlur: 10,
    });
  }

  // 2. 主角全寬區塊：總噸位（比上週已移至右上區塊，避免重複顯示）
  const heroY = topY + topH + gap;
  const heroH = 332;
  drawTile(padX, heroY, contentW, heroH, true);

  ctx.font = fontSpec(800, 34);
  drawTextShadowed(ctx, heading, padX + 38, heroY + 66, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });

  const bigSize = fitFontSize(ctx, `${tonnageDigits} 公斤`, 900, 148, 84, contentW - 76);
  ctx.font = fontSpec(900, bigSize);
  drawTextShadowed(ctx, `${tonnageDigits} 公斤`, padX + 38, heroY + 234, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 24,
  });

  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX + 38, heroY + heroH - 28, 190, 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  roundRectPath(ctx, padX + 244, heroY + heroH - 28, contentW - 282, 8, 4);
  ctx.fill();
  ctx.restore();

  // 3. PR 清單獨立區塊
  let curY = heroY + heroH + gap;
  if (prLines.length > 0) {
    curY = drawPrListBlock(ctx, prLines, {
      x: padX,
      y: curY,
      width: contentW,
      align: "left",
      transparent,
      compact: extras.length > 2,
    });
    curY += gap;
  }

  // 4. 下方選配數據格
  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: padX,
      y: curY,
      width: contentW,
      maxBottomY: 1765,
      cellH: 152,
      gapX: gap,
      gapY: gap,
      transparent,
      align: "left",
      cardFill: "rgba(12, 12, 16, 0.72)",
      labelColor: "rgba(255, 255, 255, 0.72)",
    });
  }
}

/** 版型 6：熾橘衝擊（大膽品牌橘頂部橫幅配純黑官方標誌、左側粗橘條總噸位、PR 清單與數據格）。 */
function renderBoldOrangeLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);
  const transparent = options.transparent;

  // 1. 頂部大膽品牌橘視覺區塊
  const bannerY = 132;
  const bannerH = 266;
  ctx.save();
  if (!transparent) {
    ctx.shadowColor = "rgba(255, 90, 31, 0.35)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = BRAND_ORANGE;
    roundRectPath(ctx, padX, bannerY, contentW, bannerH, 28);
    ctx.fill();
  } else {
    ctx.strokeStyle = BRAND_ORANGE;
    ctx.lineWidth = 6;
    roundRectPath(ctx, padX, bannerY, contentW, bannerH, 28);
    ctx.stroke();
  }
  ctx.restore();

  const logoBox = drawOfficialLogo(ctx, logo, {
    x: padX + 34,
    y: bannerY + 20,
    height: 226,
    align: "left",
    color: transparent ? "#ffffff" : DARK_INK,
    shadow: transparent,
  });

  const infoX = logoBox.x + logoBox.width + 36;
  const infoMaxW = padX + contentW - infoX - 30;
  const bannerInk = transparent ? "#ffffff" : DARK_INK;
  const bannerSubInk = transparent ? "rgba(255, 255, 255, 0.85)" : "rgba(10, 10, 11, 0.78)";
  const bannerShadow = transparent ? 0.55 : 0;

  let by = bannerY + 72;
  ctx.font = fontSpec(900, 23, FONT_MONO);
  drawTextShadowed(ctx, "SESSION COMPLETED", infoX, by, {
    align: "left",
    color: bannerSubInk,
    shadowAlpha: bannerShadow,
  });
  by += 52;

  const dayStr = options.showDayName && card.dayName ? card.dayName : "訓練打卡";
  const dsSize = fitFontSize(ctx, dayStr, 900, 46, 28, infoMaxW);
  ctx.font = fontSpec(900, dsSize);
  drawTextShadowed(ctx, truncateText(ctx, dayStr, infoMaxW), infoX, by, {
    align: "left",
    color: bannerInk,
    shadowAlpha: bannerShadow,
  });
  by += 44;

  const subBits: string[] = [];
  if (options.showDate && card.date) subBits.push(formatShareDate(card.date));
  if (options.showStudentName && card.studentName) subBits.push(card.studentName);
  if (subBits.length > 0) {
    ctx.font = fontSpec(800, 26);
    drawTextShadowed(ctx, truncateText(ctx, subBits.join(" · "), infoMaxW), infoX, by, {
      align: "left",
      color: bannerSubInk,
      shadowAlpha: bannerShadow,
    });
  }

  if (vs) {
    drawDeltaPill(ctx, padX + contentW - 28, bannerY + bannerH - 42, vs.text, vs.comp.deltaPct, {
      align: "right",
      fontSize: 24,
      height: 44,
      onOrangeBanner: !transparent,
      transparent,
    });
  }

  // 2. 中段主角：左側粗橘條＋超大總噸位
  const stat1Y = 532;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, stat1Y - 38, 14, 218, 7);
  ctx.fill();
  ctx.restore();

  ctx.font = fontSpec(800, 38);
  drawTextShadowed(ctx, heading, padX + 42, stat1Y, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 12,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 148, 84, contentW - 48);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, padX + 42, stat1Y + 154, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 26,
    shadowAlpha: 0.65,
  });

  // 3. PR 清單與底部選配數據
  let curY = stat1Y + 234;
  if (prLines.length > 0) {
    curY = drawPrListBlock(ctx, prLines, {
      x: padX,
      y: curY,
      width: contentW,
      align: "left",
      transparent,
      compact: extras.length > 2,
    });
    curY += 26;
  }

  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: padX,
      y: curY,
      width: contentW,
      maxBottomY: 1765,
      cellH: 142,
      transparent,
      align: "left",
      cardFill: "rgba(14, 14, 18, 0.78)",
      cardStroke: "rgba(255, 90, 31, 0.35)",
      labelColor: BRAND_ORANGE_BRIGHT,
      topAccentBar: true,
    });
  }
}

/** 版型 7：角落極簡（無底框純文字排版，右上角清晰官方標誌、左下角總噸位、比上週與 PR 清單）。 */
function renderCornerMinimalLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup, options.volumeScope);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const heading = tonnageHeadingLabel(options.volumeScope, options.includeWarmup);
  const vs = activeVsLastWeekText(card, options);
  const prLines = activePrLines(card, options, 3);
  const extras = collectExtras(card, options);

  // 右上角：清楚可辨的白色官方標誌
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: SHARE_CARD_WIDTH - padX,
    y: 96,
    height: 244,
    align: "right",
    color: "#ffffff",
    shadow: true,
  });

  // 左上角：日期、訓練日與姓名
  let topLeftY = 158;
  const leftMaxW = contentW - logoBox.width - 36;
  if (options.showDate && card.date) {
    ctx.font = fontSpec(800, 28, FONT_MONO);
    drawTextShadowed(ctx, formatShareDate(card.date), padX, topLeftY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.85)",
      shadowBlur: 12,
    });
    topLeftY += 46;
  }
  if (options.showDayName && card.dayName) {
    const dnSize = fitFontSize(ctx, card.dayName, 900, 40, 24, leftMaxW);
    ctx.font = fontSpec(900, dnSize);
    drawTextShadowed(ctx, truncateText(ctx, card.dayName, leftMaxW), padX, topLeftY, {
      align: "left",
      color: "#ffffff",
      shadowBlur: 14,
    });
    topLeftY += 44;
  }
  if (options.showStudentName && card.studentName) {
    ctx.font = fontSpec(700, 26);
    drawTextShadowed(ctx, truncateText(ctx, card.studentName, leftMaxW), padX, topLeftY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.78)",
      shadowBlur: 10,
    });
  }

  // 左下角純文字疊加（動態計算高度，緊貼安全下緣並留白給中間照片）
  const vsH = vs ? 72 : 0;
  const prH = prLines.length > 0 ? 44 + prLines.length * 42 + 18 : 0;
  const extraRows = extras.length > 0 ? Math.ceil(Math.min(extras.length, 4) / (extras.length === 1 ? 1 : 2)) : 0;
  const extraH = extraRows > 0 ? 22 + extraRows * 84 : 0;
  const blockH = 148 + vsH + prH + extraH;
  const startY = 1756 - blockH;

  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, startY - 24, 8, blockH + 14, 4);
  ctx.fill();
  ctx.restore();

  const tx = padX + 34;
  const textMaxW = contentW - 34;

  // 總噸位
  ctx.font = fontSpec(800, 30);
  drawTextShadowed(ctx, heading, tx, startY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 12,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 112, 66, textMaxW);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, tx, startY + 112, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 22,
    shadowAlpha: 0.7,
  });

  let curY = startY + 148;
  if (vs) {
    drawDeltaPill(ctx, tx, curY + 28, vs.text, vs.comp.deltaPct, {
      align: "left",
      fontSize: 26,
      height: 48,
      transparent: options.transparent,
    });
    curY += vsH;
  }

  if (prLines.length > 0) {
    ctx.font = fontSpec(900, 23);
    drawTextShadowed(ctx, "突破紀錄", tx, curY + 28, {
      align: "left",
      color: BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
    });
    let py = curY + 68;
    for (const line of prLines) {
      const isOverflow = line.startsWith("等 ");
      const fSize = fitFontSize(ctx, line, isOverflow ? 700 : 900, isOverflow ? 24 : 30, 20, textMaxW);
      ctx.font = fontSpec(isOverflow ? 700 : 900, fSize);
      drawTextShadowed(ctx, truncateText(ctx, line, textMaxW), tx, py, {
        align: "left",
        color: isOverflow ? "rgba(255, 255, 255, 0.78)" : "#ffffff",
        shadowBlur: 14,
        shadowAlpha: 0.7,
      });
      py += 42;
    }
    curY += prH;
  }

  if (extras.length > 0) {
    const list = extras.slice(0, 4);
    const cols = list.length === 1 ? 1 : 2;
    const colW = cols === 1 ? textMaxW : (textMaxW - 28) / 2;
    const baseExtraY = curY + 26;

    list.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ex = tx + col * (colW + 28);
      const ey = baseExtraY + row * 84;

      ctx.font = fontSpec(700, 22);
      drawTextShadowed(ctx, truncateText(ctx, item.label, colW), ex, ey, {
        align: "left",
        color: "rgba(255, 255, 255, 0.74)",
        shadowBlur: 10,
      });
      const vSize = fitFontSize(ctx, item.value, 900, 34, 22, colW);
      ctx.font = fontSpec(900, vSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, colW), ex, ey + 38, {
        align: "left",
        color: "#ffffff",
        shadowBlur: 14,
        shadowAlpha: 0.65,
      });
    });
  }
}

/** 將打卡分享圖繪製到 1080×1920 的 Canvas 上。 */
export function renderShareCard({
  canvas,
  card,
  options,
  photo,
  logo,
  videoOverlay = false,
}: RenderShareCardInput): void {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  if (videoOverlay) {
    // 影片疊加模式：保留透明底透出影片，加上淡暗色上下保護漸層讓文字與官方標誌清楚
    drawReadabilityScrim(ctx, options.layout, true);
  } else if (!options.transparent) {
    if (photo) {
      drawPhotoBackground(ctx, photo, options.layout);
    } else {
      drawPresetBackground(ctx, options.bgPreset);
    }
  }

  // 7 種版型（每一款皆含官方 Realm Breaker 標誌、總噸位與選配數據）
  switch (options.layout) {
    case "minimal-bar":
      renderMinimalBarLayout(ctx, card, options, logo);
      break;
    case "big-number":
      renderBigNumberLayout(ctx, card, options, logo);
      break;
    case "medal":
      renderMedalLayout(ctx, card, options, logo);
      break;
    case "split-poster":
      renderSplitPosterLayout(ctx, card, options, logo);
      break;
    case "bold-orange":
      renderBoldOrangeLayout(ctx, card, options, logo);
      break;
    case "corner-minimal":
      renderCornerMinimalLayout(ctx, card, options, logo);
      break;
    case "classic":
    default:
      renderClassicLayout(ctx, card, options, logo);
      break;
  }
}

/** 將 Canvas 轉為 PNG Blob。 */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("無法產生圖片檔案"));
      },
      "image/png",
    );
  });
}
