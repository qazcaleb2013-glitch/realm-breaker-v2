import {
  activeVolumeStats,
  formatBestSet,
  formatDurationSeconds,
  formatE1rm,
  formatKgNumber,
  formatSessionRpe,
  formatShareDate,
  formatTonnageKg,
  type ShareCardBgPreset,
  type ShareCardData,
  type ShareCardOptions,
} from "@/lib/share-card";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;

const BRAND_ORANGE = "#ff5a1f";
const BRAND_ORANGE_BRIGHT = "#ff7846";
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
 * 以離屏畫布 source-in 進行無鋸齒純色染色，確保在深色、橘色、淺色與透明貼紙背景上皆清晰無黑邊。
 * 回傳繪製完成後的實際寬高與邊界。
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
        align === "center" ? Math.round(opts.x - drawW / 2) : align === "right" ? Math.round(opts.x - drawW) : Math.round(opts.x);
      const drawY = Math.round(opts.y);

      // 透過 2 倍超取樣離屏畫布染色，保持細星尖與字體邊緣銳利且無任何雜邊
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
          ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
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

  // 極端離線備援：以向量重現四角星加軌道環與 REALM | BREAKER
  const drawW = Math.round(drawH * 0.79);
  const drawX =
    align === "center" ? Math.round(opts.x - drawW / 2) : align === "right" ? Math.round(opts.x - drawW) : Math.round(opts.x);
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

/** 繪製 cover 裁切的滿版照片背景，依版型調整淡暗色漸層讓文字與標誌清楚。 */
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

  const grad = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  if (layout === "minimal-bar" || layout === "corner-minimal") {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.46)");
    grad.addColorStop(0.22, "rgba(8, 8, 10, 0.08)");
    grad.addColorStop(0.54, "rgba(8, 8, 10, 0.12)");
    grad.addColorStop(0.75, "rgba(8, 8, 10, 0.66)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.88)");
  } else if (layout === "big-number" || layout === "split-poster" || layout === "bold-orange") {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.56)");
    grad.addColorStop(0.38, "rgba(8, 8, 10, 0.46)");
    grad.addColorStop(0.74, "rgba(8, 8, 10, 0.58)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.82)");
  } else if (layout === "ticket") {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.45)");
    grad.addColorStop(0.5, "rgba(8, 8, 10, 0.35)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.55)");
  } else {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.48)");
    grad.addColorStop(0.26, "rgba(8, 8, 10, 0.24)");
    grad.addColorStop(0.54, "rgba(8, 8, 10, 0.34)");
    grad.addColorStop(0.82, "rgba(8, 8, 10, 0.46)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.68)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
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

/**
 * 繪製正面對稱風格的橘色線條槓鈴（直橫槓、兩側乾淨大槓片輪廓），
 * 以離屏畫布 destination-out 處理遮擋，確保槓片內部鏤空可真實透出背景照片或維持透明貼紙背景。
 */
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
  const vol = activeVolumeStats(card, options.includeWarmup);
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
    items.push({ label: "總組數 / 次數", value: `${vol.sets} 組 · ${vol.reps} 下` });
  }
  if (options.showSessionRpe) {
    const rpeText = formatSessionRpe(card.sessionRpe);
    if (rpeText) items.push({ label: "單次疲勞度", value: rpeText });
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

function prPillText(card: ShareCardData, compact = false): string {
  if (card.prRecords.length === 0) return "";
  if (compact) return "NEW PR";
  const top = card.prRecords[0];
  const detail = `NEW PR · ${top.exercise} ${formatKgNumber(top.loadKg)} kg × ${top.reps}`;
  return detail.length <= 28 ? detail : "NEW PR 突破紀錄";
}

function drawPrPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  opts: {
    align?: "center" | "left" | "right";
    bg?: string;
    fg?: string;
    fontSize?: number;
    height?: number;
    shadow?: boolean;
  } = {},
) {
  const align = opts.align ?? "center";
  const fontSize = opts.fontSize ?? 26;
  const pillH = opts.height ?? 48;
  ctx.save();
  ctx.font = fontSpec(900, fontSize);
  const textW = ctx.measureText(text).width;
  const padX = 24;
  const pillW = textW + padX * 2;
  const left = align === "center" ? x - pillW / 2 : align === "right" ? x - pillW : x;
  const top = y - pillH / 2;

  if (opts.shadow !== false) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
  }
  ctx.fillStyle = opts.bg ?? BRAND_ORANGE;
  roundRectPath(ctx, left, top, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.fillStyle = opts.fg ?? DARK_INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + pillW / 2, y + 1);
  ctx.restore();
}

/** 通用 1 至 4 格選配數據網格（安全高於 IG 底部操作列）。 */
function drawExtrasGrid(
  ctx: CanvasRenderingContext2D,
  extras: ExtraItem[],
  opts: {
    x: number;
    y: number;
    width: number;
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
) {
  if (extras.length === 0) return;
  const list = extras.slice(0, 4);
  const cols = list.length === 1 ? 1 : 2;
  const gapX = opts.gapX ?? 22;
  const gapY = opts.gapY ?? 20;
  const cellW = cols === 1 ? opts.width : (opts.width - gapX) / 2;
  const cellH = opts.cellH ?? 116;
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
      ctx.fillStyle = opts.cardFill ?? "rgba(12, 12, 16, 0.62)";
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
        roundRectPath(ctx, cx, cy + 14, 6, cellH - 28, 3);
      }
      ctx.fill();
      ctx.restore();
    }

    const tx = align === "center" ? cx + cw / 2 : cx + 26;
    const maxTextW = cw - (align === "center" ? 36 : 48);

    ctx.font = fontSpec(700, 24);
    drawTextShadowed(ctx, truncateText(ctx, item.label, maxTextW), tx, cy + Math.round(cellH * 0.36), {
      align,
      color: opts.labelColor ?? BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
      shadowOffsetY: 2,
    });

    const valSize = fitFontSize(ctx, item.value, 900, 40, 24, maxTextW);
    ctx.font = fontSpec(900, valSize);
    drawTextShadowed(ctx, truncateText(ctx, item.value, maxTextW), tx, cy + Math.round(cellH * 0.77), {
      align,
      color: "#ffffff",
      shadowBlur: 14,
      shadowOffsetY: 3,
    });
  });
}

function durationDisplay(card: ShareCardData, includeWarmup: boolean): { label: string; value: string } {
  const durationText = formatDurationSeconds(card.durationSeconds);
  if (durationText) return { label: "執行時間", value: durationText };
  const vol = activeVolumeStats(card, includeWarmup);
  return { label: "完成組數", value: `${vol.sets} 組 · ${vol.reps} 下` };
}

/** 版型 1：經典槓鈴（置中官方標誌、總噸位、正面橘色線條槓鈴、執行時間、選配數據列）。 */
function renderClassicLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 1. 頂部置中官方標誌（放大至 270px，手機限動上標誌與文字依然清楚可辨）
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: cx,
    y: 84,
    height: 270,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  // 頂部選配資訊
  let metaCursorY = logoBox.bottomY + 30;
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 30, 22, 900);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, metaLine, cx, metaCursorY, { color: "rgba(255, 255, 255, 0.88)", shadowBlur: 12 });
    metaCursorY += 48;
  }
  if (hasPr) {
    drawPrPill(ctx, cx, metaCursorY + 6, prPillText(card), { align: "center" });
  }

  const hasExtras = extras.length > 0;
  const shiftUp = hasExtras ? (extras.length > 2 ? -10 : 8) : 28;

  // 2. 總噸位
  const tonnageLabelY = 562 + shiftUp;
  ctx.font = fontSpec(800, 44);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位（含熱身）" : "總噸位", cx, tonnageLabelY, {
    color: "rgba(255, 255, 255, 0.94)",
    shadowBlur: 14,
  });

  const tonnageSize = fitFontSize(ctx, tonnageText, 900, 122, 74, 940);
  ctx.font = fontSpec(900, tonnageSize);
  drawTextShadowed(ctx, tonnageText, cx, tonnageLabelY + 122, {
    color: "#ffffff",
    shadowBlur: 24,
    shadowAlpha: 0.65,
    shadowOffsetY: 6,
  });

  // 3. 中央正面對稱橘色線條槓鈴
  drawOrangeBarbell(ctx, cx, 882 + shiftUp, 0.95);

  // 4. 執行時間
  const timeLabelY = 1126 + shiftUp;
  ctx.font = fontSpec(800, 44);
  drawTextShadowed(ctx, dur.label, cx, timeLabelY, { color: "rgba(255, 255, 255, 0.94)", shadowBlur: 14 });
  const durSize = fitFontSize(ctx, dur.value, 900, 114, 70, 920);
  ctx.font = fontSpec(900, durSize);
  drawTextShadowed(ctx, dur.value, cx, timeLabelY + 116, {
    color: "#ffffff",
    shadowBlur: 24,
    shadowAlpha: 0.65,
    shadowOffsetY: 6,
  });

  // 5. 底部選配額外項目
  if (hasExtras) {
    drawExtrasGrid(ctx, extras, {
      x: 80,
      y: extras.length > 2 ? 1408 : 1460,
      width: 920,
      cellH: 114,
      transparent: options.transparent,
      align: "center",
    });
  }
}

/** 版型 2：極簡底列（上方大片留白給照片，左上方清楚呈現官方標誌，底部精準數據列）。 */
function renderMinimalBarLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 頂部左側官方標誌（放大至 248px，手機限動清晰可讀）＋右側 PR 標籤
  drawOfficialLogo(ctx, logo, {
    x: padX,
    y: 96,
    height: 248,
    align: "left",
    color: "#ffffff",
    shadow: true,
  });
  if (hasPr) {
    drawPrPill(ctx, SHARE_CARD_WIDTH - padX, 174, "NEW PR", { align: "right" });
  }

  // 底部資訊列
  const hasExtras = extras.length > 0;
  const twoRowExtras = extras.length >= 3;
  const barH = !hasExtras ? 286 : twoRowExtras ? 518 : 420;
  const barY = 1768 - barH;

  if (!options.transparent) {
    ctx.save();
    ctx.fillStyle = "rgba(10, 10, 13, 0.8)";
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

  let curY = barY + 56;
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 28, 20, contentW - 24);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, truncateText(ctx, metaLine, contentW - 24), padX + 12, curY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.84)",
      shadowBlur: 10,
    });
    curY += 54;
  } else {
    curY += 12;
  }

  const colW = contentW / 2;
  ctx.font = fontSpec(700, 26);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位（含熱身）" : "總噸位", padX + 12, curY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 68, 44, colW - 24);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, padX + 12, curY + 76, { align: "left", color: "#ffffff", shadowBlur: 18 });

  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + colW, curY - 18);
  ctx.lineTo(padX + colW, curY + 86);
  ctx.stroke();
  ctx.restore();

  const rightColX = padX + colW + 30;
  ctx.font = fontSpec(700, 26);
  drawTextShadowed(ctx, dur.label, rightColX, curY, { align: "left", color: BRAND_ORANGE_BRIGHT, shadowBlur: 10 });
  const dSize = fitFontSize(ctx, dur.value, 900, 68, 42, colW - 38);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, dur.value, rightColX, curY + 76, { align: "left", color: "#ffffff", shadowBlur: 18 });

  if (hasExtras) {
    const divY = curY + 114;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX + 12, divY);
    ctx.lineTo(SHARE_CARD_WIDTH - padX - 12, divY);
    ctx.stroke();
    ctx.restore();

    const list = extras.slice(0, 4);
    const cols = list.length === 1 ? 1 : 2;
    const gapX = 28;
    const rowH = 98;
    const slotW = cols === 1 ? contentW - 24 : (contentW - 24 - gapX) / 2;
    const baseRowY = divY + 46;

    list.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const sx = padX + 12 + col * (slotW + gapX);
      const sy = baseRowY + row * rowH;

      ctx.font = fontSpec(700, 23);
      drawTextShadowed(ctx, truncateText(ctx, item.label, slotW - 8), sx, sy, {
        align: "left",
        color: "rgba(255, 255, 255, 0.68)",
        shadowBlur: 8,
      });
      const vSize = fitFontSize(ctx, item.value, 800, 36, 22, slotW - 8);
      ctx.font = fontSpec(800, vSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, slotW - 8), sx, sy + 44, {
        align: "left",
        color: "#ffffff",
        shadowBlur: 12,
      });
    });
  }
}

/** 版型 3：海報大字（超大等寬總噸位＋清晰官方標誌＋精準儀表數據格）。 */
function renderBigNumberLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 76;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageDigits = Math.max(0, Math.round(vol.tonnageKg)).toLocaleString("en-US");
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 1. 頂部列：左側放大官方標誌（248px）、右側日期與訓練日資訊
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
    rightY += 50;
  }
  if (hasPr) {
    drawPrPill(ctx, SHARE_CARD_WIDTH - padX, Math.max(rightY + 12, 260), prPillText(card, true), { align: "right" });
  }

  // 2. 超大總噸位主角區
  const heroTopY = 434;
  ctx.font = fontSpec(800, 34);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身組" : "總噸位", padX, heroTopY, {
    align: "left",
    color: BRAND_ORANGE,
    shadowBlur: 10,
  });

  const bigNumSize = fitFontSize(ctx, tonnageDigits, 900, 212, 128, contentW);
  ctx.font = fontSpec(900, bigNumSize);
  drawTextShadowed(ctx, tonnageDigits, padX - 6, heroTopY + bigNumSize + 8, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 28,
    shadowAlpha: 0.65,
    shadowOffsetY: 8,
  });

  const unitY = heroTopY + bigNumSize + 94;
  ctx.font = fontSpec(800, 50);
  drawTextShadowed(ctx, "公斤", padX, unitY, { align: "left", color: "rgba(255, 255, 255, 0.86)", shadowBlur: 14 });

  const barLineY = unitY + 44;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, barLineY, 160, 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(padX + 176, barLineY + 3, contentW - 176, 2);
  ctx.restore();

  // 3. 執行時間
  const durLabelY = barLineY + 72;
  ctx.font = fontSpec(800, 32);
  drawTextShadowed(ctx, dur.label, padX, durLabelY, { align: "left", color: BRAND_ORANGE_BRIGHT, shadowBlur: 10 });
  const dSize = fitFontSize(ctx, dur.value, 900, 110, 70, contentW);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, dur.value, padX, durLabelY + dSize + 10, { align: "left", color: "#ffffff", shadowBlur: 20 });

  // 4. 儀表數據格
  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: padX,
      y: Math.max(durLabelY + 186, 1296),
      width: contentW,
      cellH: 146,
      transparent: options.transparent,
      align: "left",
      cardFill: "rgba(14, 14, 18, 0.72)",
      labelColor: "rgba(255, 255, 255, 0.74)",
    });
  }
}

/** 版型 4：完賽徽章（馬拉松獎牌圓環與刻度，置中官方標誌＋總噸位＋執行時間，具儀式感）。 */
function renderMedalLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  const hasExtras = extras.length > 0;
  const medalY = hasExtras ? (extras.length > 2 ? 644 : 694) : 784;
  const outerR = 414;
  const innerR = 370;

  // 獎牌底盤與雙層精準儀表圓環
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

  // 外環（品牌橘）
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = BRAND_ORANGE;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, medalY, outerR, 0, Math.PI * 2);
  ctx.stroke();

  // 內細環（半透明白）
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, medalY, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // 圓周 36 格精準刻度（馬拉松獎牌與槓片紋理感）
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

  // 徽章內頂部：官方標誌（清晰居中放大至 214px）
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: cx,
    y: medalY - 336,
    height: 214,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  // 完課短標
  ctx.font = fontSpec(800, 26);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身" : "完課總噸位", cx, logoBox.bottomY + 34, {
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });

  // 核心大字：總噸位
  const tSize = fitFontSize(ctx, tonnageText, 900, 94, 58, 660);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, cx, logoBox.bottomY + 124, { color: "#ffffff", shadowBlur: 20 });

  // 精簡分隔線
  const divY = logoBox.bottomY + 158;
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 190, divY);
  ctx.lineTo(cx + 190, divY);
  ctx.stroke();
  ctx.restore();

  // 執行時間
  ctx.font = fontSpec(800, 26);
  drawTextShadowed(ctx, dur.label, cx, divY + 44, { color: "rgba(255, 255, 255, 0.78)", shadowBlur: 10 });
  const dSize = fitFontSize(ctx, dur.value, 900, 74, 48, 600);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, dur.value, cx, divY + 120, { color: "#ffffff", shadowBlur: 18 });

  // 圓環下方獨立資訊區（與橘色外框保留明確間距，完全不蓋住圓環）
  const circleBottomY = medalY + outerR + 5;
  let belowY = circleBottomY + 44;

  if (hasPr) {
    drawPrPill(ctx, cx, belowY + 26, prPillText(card), { align: "center", fontSize: 27, height: 54 });
    belowY += 86;
    if (metaLine) {
      const mSize = fitFontSize(ctx, metaLine, 700, 28, 20, 880);
      ctx.font = fontSpec(700, mSize);
      drawTextShadowed(ctx, metaLine, cx, belowY + 14, { color: "rgba(255, 255, 255, 0.88)", shadowBlur: 12 });
      belowY += 46;
    }
  } else if (metaLine) {
    drawPrPill(ctx, cx, belowY + 26, metaLine.length <= 28 ? metaLine : card.dayName || formatShareDate(card.date), {
      align: "center",
      bg: BRAND_ORANGE,
      fg: DARK_INK,
      fontSize: 26,
      height: 52,
    });
    belowY += 84;
  }

  // 徽章下方選配數據格（嚴格接在 PR 與日期下方並留白）
  if (hasExtras) {
    drawExtrasGrid(ctx, extras, {
      x: 80,
      y: belowY + 20,
      width: 920,
      cellH: 112,
      transparent: options.transparent,
      align: "center",
    });
  }
}

/** 版型 5：訓練票券（熱感應收據／完課票根，淺紙底配純黑官方標誌；透明模式改為白線票框配白標誌）。 */
function renderTicketLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;
  const transparent = options.transparent;

  const ticketW = 840;
  const ticketX = (SHARE_CARD_WIDTH - ticketW) / 2;
  const ticketY = 176;
  const ticketH = 1528;
  const notchY = 668;
  const notchR = 26;

  const inkPrimary = transparent ? "#ffffff" : DARK_INK;
  const inkMuted = transparent ? "rgba(255, 255, 255, 0.78)" : "#565860";
  const dividerColor = transparent ? "rgba(255, 255, 255, 0.42)" : "rgba(15, 16, 18, 0.22)";
  const textShadowAlpha = transparent ? 0.55 : 0;

  // 繪製帶左右圓缺口的票券外形
  ctx.save();
  const buildTicketPath = () => {
    const r = 28;
    const right = ticketX + ticketW;
    const bottom = ticketY + ticketH;
    ctx.beginPath();
    ctx.moveTo(ticketX + r, ticketY);
    ctx.lineTo(right - r, ticketY);
    ctx.quadraticCurveTo(right, ticketY, right, ticketY + r);
    ctx.lineTo(right, notchY - notchR);
    ctx.arc(right, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(right, bottom - r);
    ctx.quadraticCurveTo(right, bottom, right - r, bottom);
    ctx.lineTo(ticketX + r, bottom);
    ctx.quadraticCurveTo(ticketX, bottom, ticketX, bottom - r);
    ctx.lineTo(ticketX, notchY + notchR);
    ctx.arc(ticketX, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(ticketX, ticketY + r);
    ctx.quadraticCurveTo(ticketX, ticketY, ticketX + r, ticketY);
    ctx.closePath();
  };

  buildTicketPath();
  if (!transparent) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = "#f5f3ec";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(15, 16, 18, 0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 票券頂部橘色品牌條
    ctx.save();
    buildTicketPath();
    ctx.clip();
    ctx.fillStyle = BRAND_ORANGE;
    ctx.fillRect(ticketX, ticketY, ticketW, 18);
    ctx.restore();
  } else {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();

  const innerX = ticketX + 58;
  const innerRight = ticketX + ticketW - 58;
  const innerW = innerRight - innerX;

  // 1. 票券上方：官方標誌（淺紙上用純黑、透明貼紙用純白，232px 清楚可讀）
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: cx,
    y: ticketY + 42,
    height: 232,
    align: "center",
    color: transparent ? "#ffffff" : DARK_INK,
    shadow: transparent,
  });

  ctx.font = fontSpec(800, 24, FONT_MONO);
  drawTextShadowed(ctx, "WORKOUT CHECK-IN PASS", cx, logoBox.bottomY + 32, {
    color: BRAND_ORANGE,
    shadowAlpha: textShadowAlpha,
    shadowBlur: 10,
  });

  const metaParts: string[] = [];
  if (options.showDayName && card.dayName) metaParts.push(card.dayName);
  if (options.showDate && card.date) metaParts.push(formatShareDate(card.date));
  if (metaParts.length > 0) {
    const line = metaParts.join("  ·  ");
    const mSize = fitFontSize(ctx, line, 800, 32, 22, innerW);
    ctx.font = fontSpec(800, mSize);
    drawTextShadowed(ctx, line, cx, logoBox.bottomY + 78, {
      color: inkPrimary,
      shadowAlpha: textShadowAlpha,
      shadowBlur: 12,
    });
  }

  if (hasPr) {
    drawPrPill(ctx, cx, notchY - 56, prPillText(card), {
      align: "center",
      bg: BRAND_ORANGE,
      fg: transparent ? DARK_INK : "#ffffff",
      fontSize: 24,
      height: 44,
      shadow: transparent,
    });
  }

  // 撕票虛線
  ctx.save();
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(ticketX + notchR + 14, notchY);
  ctx.lineTo(ticketX + ticketW - notchR - 14, notchY);
  ctx.stroke();
  ctx.restore();

  // 2. 核心兩大總計（收據大字風格）
  let rowY = notchY + 76;
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位（含熱身）" : "總噸位", innerX, rowY, {
    align: "left",
    color: inkMuted,
    shadowAlpha: textShadowAlpha,
  });
  const tonSize = fitFontSize(ctx, tonnageText, 900, 96, 62, innerW);
  ctx.font = fontSpec(900, tonSize);
  drawTextShadowed(ctx, tonnageText, innerX, rowY + 96, {
    align: "left",
    color: inkPrimary,
    shadowAlpha: textShadowAlpha,
    shadowBlur: 18,
  });

  rowY += 164;
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, dur.label, innerX, rowY, {
    align: "left",
    color: inkMuted,
    shadowAlpha: textShadowAlpha,
  });
  const durSize = fitFontSize(ctx, dur.value, 900, 82, 54, innerW);
  ctx.font = fontSpec(900, durSize);
  drawTextShadowed(ctx, dur.value, innerX, rowY + 84, {
    align: "left",
    color: BRAND_ORANGE,
    shadowAlpha: textShadowAlpha,
    shadowBlur: 16,
  });

  // 3. 選配明細列（收據逐項清單）
  const receiptRows: ExtraItem[] = [...extras];
  if (options.showStudentName && card.studentName) {
    receiptRows.push({ label: "訓練者", value: card.studentName });
  }

  const listTopY = rowY + 132;
  ctx.save();
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(innerX, listTopY);
  ctx.lineTo(innerRight, listTopY);
  ctx.stroke();
  ctx.restore();

  let itemY = listTopY + 54;
  const stepY = receiptRows.length >= 5 ? 62 : 70;
  for (const item of receiptRows.slice(0, 5)) {
    ctx.font = fontSpec(700, 26);
    drawTextShadowed(ctx, item.label, innerX, itemY, {
      align: "left",
      color: inkMuted,
      shadowAlpha: textShadowAlpha,
    });
    const vSize = fitFontSize(ctx, item.value, 800, 32, 22, innerW * 0.62);
    ctx.font = fontSpec(800, vSize);
    drawTextShadowed(ctx, truncateText(ctx, item.value, innerW * 0.62), innerRight, itemY, {
      align: "right",
      color: inkPrimary,
      shadowAlpha: textShadowAlpha,
    });
    itemY += stepY;
  }

  // 4. 底部條碼與編號（依當日數據產生穩定幾何條紋）
  const barcodeY = ticketY + ticketH - 156;
  const barcodeH = 74;
  const seed = Math.max(1, vol.tonnageKg + (card.durationSeconds ?? 0) + card.workingSets * 37);
  ctx.save();
  ctx.fillStyle = inkPrimary;
  let bx = innerX;
  let step = 0;
  while (bx < innerRight - 10) {
    const hVal = ((seed * (step + 7) * 2654435761) >>> 0) % 10;
    const bw = hVal < 3 ? 3 : hVal < 7 ? 6 : 10;
    const gap = hVal % 2 === 0 ? 5 : 8;
    if (bx + bw <= innerRight) ctx.fillRect(bx, barcodeY, bw, barcodeH);
    bx += bw + gap;
    step += 1;
  }
  ctx.restore();

  ctx.font = fontSpec(700, 21, FONT_MONO);
  drawTextShadowed(
    ctx,
    `RB-${card.date.replaceAll("-", "")}-${String(vol.tonnageKg).padStart(5, "0")}`,
    cx,
    barcodeY + barcodeH + 38,
    { color: inkMuted, shadowAlpha: textShadowAlpha },
  );
}

/** 版型 6：分割數據（瑞士網格／Bento 模組化海報，官方標誌與數據分塊一目了然）。 */
function renderSplitPosterLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 68;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const gap = 22;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageDigits = Math.max(0, Math.round(vol.tonnageKg)).toLocaleString("en-US");
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;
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

  // 1. 頂部左右分割：左區塊放官方標誌（226px）、右區塊放日期／訓練日／PR
  const topY = 132;
  const topH = 272;
  const leftTopW = 304;
  const rightTopW = contentW - leftTopW - gap;

  drawTile(padX, topY, leftTopW, topH, false);
  drawOfficialLogo(ctx, logo, {
    x: padX + leftTopW / 2,
    y: topY + 23,
    height: 226,
    align: "center",
    color: "#ffffff",
    shadow: true,
  });

  const rightX = padX + leftTopW + gap;
  drawTile(rightX, topY, rightTopW, topH, hasPr);
  let ry = topY + 62;
  if (options.showDate && card.date) {
    ctx.font = fontSpec(800, 26, FONT_MONO);
    drawTextShadowed(ctx, formatShareDate(card.date), rightX + 32, ry, {
      align: "left",
      color: BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
    });
    ry += 50;
  }
  const dayLine = options.showDayName && card.dayName ? card.dayName : "訓練打卡完成";
  const dlSize = fitFontSize(ctx, dayLine, 900, 44, 26, rightTopW - 60);
  ctx.font = fontSpec(900, dlSize);
  drawTextShadowed(ctx, truncateText(ctx, dayLine, rightTopW - 60), rightX + 32, ry, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 14,
  });
  ry += 44;
  if (options.showStudentName && card.studentName) {
    ctx.font = fontSpec(700, 26);
    drawTextShadowed(ctx, card.studentName, rightX + 32, ry, {
      align: "left",
      color: "rgba(255, 255, 255, 0.78)",
      shadowBlur: 10,
    });
    ry += 40;
  }
  if (hasPr) {
    drawPrPill(ctx, rightX + 32, Math.min(ry + 14, topY + topH - 42), prPillText(card, true), {
      align: "left",
      fontSize: 24,
      height: 42,
    });
  }

  // 2. 主角全寬區塊：總噸位
  const heroY = topY + topH + gap;
  const heroH = 386;
  drawTile(padX, heroY, contentW, heroH, true);

  ctx.font = fontSpec(800, 32);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身組" : "總噸位", padX + 38, heroY + 68, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });

  const bigSize = fitFontSize(ctx, `${tonnageDigits} 公斤`, 900, 146, 86, contentW - 76);
  ctx.font = fontSpec(900, bigSize);
  drawTextShadowed(ctx, `${tonnageDigits} 公斤`, padX + 38, heroY + 250, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 24,
  });

  // 裝飾刻度條
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX + 38, heroY + heroH - 44, 200, 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  roundRectPath(ctx, padX + 252, heroY + heroH - 44, contentW - 290, 8, 4);
  ctx.fill();
  ctx.restore();

  // 3. 中段左右分割：執行時間 ＋ 第一個焦點數據（或總組數）
  const midY = heroY + heroH + gap;
  const midH = 264;
  const halfW = (contentW - gap) / 2;

  const firstExtra = extras[0] ?? { label: "完成組數", value: `${vol.sets} 組 · ${vol.reps} 下` };
  const remainingExtras = extras.slice(1);

  drawTile(padX, midY, halfW, midH, false);
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, dur.label, padX + 32, midY + 66, { align: "left", color: BRAND_ORANGE_BRIGHT, shadowBlur: 10 });
  const dSize = fitFontSize(ctx, dur.value, 900, 74, 44, halfW - 60);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, truncateText(ctx, dur.value, halfW - 60), padX + 32, midY + 178, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 18,
  });

  const midRightX = padX + halfW + gap;
  drawTile(midRightX, midY, halfW, midH, false);
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, truncateText(ctx, firstExtra.label, halfW - 60), midRightX + 32, midY + 66, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });
  const feSize = fitFontSize(ctx, firstExtra.value, 900, 56, 30, halfW - 60);
  ctx.font = fontSpec(900, feSize);
  drawTextShadowed(ctx, truncateText(ctx, firstExtra.value, halfW - 60), midRightX + 32, midY + 172, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 16,
  });

  // 4. 下方其餘選配數據格（最多 3 項，安全落在 y <= 1710）
  if (remainingExtras.length > 0) {
    drawExtrasGrid(ctx, remainingExtras, {
      x: padX,
      y: midY + midH + gap,
      width: contentW,
      cellH: 158,
      gapX: gap,
      gapY: gap,
      transparent,
      align: "left",
      cardFill: "rgba(12, 12, 16, 0.72)",
      labelColor: "rgba(255, 255, 255, 0.72)",
    });
  }
}

/** 版型 7：熾橘衝擊（大膽品牌橘撞色頂部橫幅配純黑官方標誌、左側橘條強調大數字）。 */
function renderBoldOrangeLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;
  const transparent = options.transparent;

  // 1. 頂部大膽品牌橘視覺區塊（非透明模式：純橘色底配純黑官方標誌；透明貼紙：橘框配白標誌）
  const bannerY = 140;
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
  const infoMaxW = padX + contentW - infoX - 34;
  const bannerInk = transparent ? "#ffffff" : DARK_INK;
  const bannerSubInk = transparent ? "rgba(255, 255, 255, 0.85)" : "rgba(10, 10, 11, 0.78)";
  const bannerShadow = transparent ? 0.55 : 0;

  let by = bannerY + 76;
  ctx.font = fontSpec(900, 24, FONT_MONO);
  drawTextShadowed(ctx, "SESSION COMPLETED", infoX, by, {
    align: "left",
    color: bannerSubInk,
    shadowAlpha: bannerShadow,
  });
  by += 54;

  const dayStr = options.showDayName && card.dayName ? card.dayName : "訓練打卡";
  const dsSize = fitFontSize(ctx, dayStr, 900, 48, 28, infoMaxW);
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

  if (hasPr) {
    drawPrPill(ctx, padX + contentW - 32, bannerY + bannerH - 42, "NEW PR", {
      align: "right",
      bg: transparent ? BRAND_ORANGE : DARK_INK,
      fg: transparent ? DARK_INK : BRAND_ORANGE,
      fontSize: 24,
      height: 44,
      shadow: transparent,
    });
  }

  // 2. 中段雙主角（左側粗橘色立條強調）
  const stat1Y = 548;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, stat1Y - 36, 14, 210, 7);
  ctx.fill();
  ctx.restore();

  ctx.font = fontSpec(800, 36);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身" : "總噸位", padX + 42, stat1Y, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 12,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 142, 82, contentW - 48);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, padX + 42, stat1Y + 148, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 26,
    shadowAlpha: 0.65,
  });

  const stat2Y = 890;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, stat2Y - 36, 14, 192, 7);
  ctx.fill();
  ctx.restore();

  ctx.font = fontSpec(800, 36);
  drawTextShadowed(ctx, dur.label, padX + 42, stat2Y, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 12,
  });
  const dSize = fitFontSize(ctx, dur.value, 900, 120, 72, contentW - 48);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, dur.value, padX + 42, stat2Y + 132, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 24,
    shadowAlpha: 0.65,
  });

  // 3. 底部選配數據（頂部橘線強調）
  if (extras.length > 0) {
    drawExtrasGrid(ctx, extras, {
      x: padX,
      y: extras.length > 2 ? 1264 : 1390,
      width: contentW,
      cellH: 146,
      transparent,
      align: "left",
      cardFill: "rgba(14, 14, 18, 0.78)",
      cardStroke: "rgba(255, 90, 31, 0.35)",
      labelColor: BRAND_ORANGE_BRIGHT,
      topAccentBar: true,
    });
  }
}

/** 版型 8：角落極簡（無底框純文字排版，右上角清晰官方標誌、左下角核心數據，最大限度保留照片）。 */
function renderCornerMinimalLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
) {
  const padX = 72;
  const contentW = SHARE_CARD_WIDTH - padX * 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const dur = durationDisplay(card, options.includeWarmup);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 右上角：清楚可辨的白色官方標誌（244px）
  const logoBox = drawOfficialLogo(ctx, logo, {
    x: SHARE_CARD_WIDTH - padX,
    y: 96,
    height: 244,
    align: "right",
    color: "#ffffff",
    shadow: true,
  });

  // 左上角：極簡日期、訓練日與 PR 標籤
  let topLeftY = 166;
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
    topLeftY += 42;
  }
  if (options.showStudentName && card.studentName) {
    ctx.font = fontSpec(700, 26);
    drawTextShadowed(ctx, truncateText(ctx, card.studentName, leftMaxW), padX, topLeftY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.78)",
      shadowBlur: 10,
    });
    topLeftY += 42;
  }
  if (hasPr) {
    drawPrPill(ctx, padX, topLeftY + 14, "NEW PR", { align: "left", fontSize: 24, height: 42 });
  }

  // 左下角純文字疊加（無底框，左側細橘線對齊）
  const extraRows = extras.length > 0 ? Math.ceil(extras.length / 2) : 0;
  const blockH = 290 + extraRows * 86;
  const startY = 1756 - blockH;

  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, startY - 24, 8, blockH + 10, 4);
  ctx.fill();
  ctx.restore();

  const tx = padX + 34;
  const textMaxW = contentW - 34;

  // 總噸位與執行時間上下排列
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身" : "總噸位", tx, startY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 12,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 102, 64, textMaxW);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, tx, startY + 104, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 22,
    shadowAlpha: 0.7,
  });

  const durY = startY + 162;
  ctx.font = fontSpec(800, 28);
  drawTextShadowed(ctx, dur.label, tx, durY, { align: "left", color: BRAND_ORANGE_BRIGHT, shadowBlur: 12 });
  const dSize = fitFontSize(ctx, dur.value, 900, 82, 54, textMaxW);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, dur.value, tx, durY + 84, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 20,
    shadowAlpha: 0.7,
  });

  // 選配數據（純文字 2 欄排列，乾淨無遮擋）
  if (extras.length > 0) {
    const list = extras.slice(0, 4);
    const cols = list.length === 1 ? 1 : 2;
    const colW = cols === 1 ? textMaxW : (textMaxW - 28) / 2;
    const baseExtraY = durY + 136;

    list.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ex = tx + col * (colW + 28);
      const ey = baseExtraY + row * 86;

      ctx.font = fontSpec(700, 23);
      drawTextShadowed(ctx, truncateText(ctx, item.label, colW), ex, ey, {
        align: "left",
        color: "rgba(255, 255, 255, 0.74)",
        shadowBlur: 10,
      });
      const vSize = fitFontSize(ctx, item.value, 900, 36, 24, colW);
      ctx.font = fontSpec(900, vSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, colW), ex, ey + 40, {
        align: "left",
        color: "#ffffff",
        shadowBlur: 14,
        shadowAlpha: 0.65,
      });
    });
  }
}

/** 將打卡分享圖繪製到 1080×1920 的 Canvas 上。 */
export function renderShareCard({ canvas, card, options, photo, logo }: RenderShareCardInput): void {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  // 背景層：透明貼紙模式不畫底色；有自選照片時以 cover 裁切＋淡暗色漸層；否則畫內建背景
  if (!options.transparent) {
    if (photo) {
      drawPhotoBackground(ctx, photo, options.layout);
    } else {
      drawPresetBackground(ctx, options.bgPreset);
    }
  }

  // 8 種版型層（每種皆含官方 Realm Breaker 標誌、總噸位與執行時間）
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
    case "ticket":
      renderTicketLayout(ctx, card, options, logo);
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
