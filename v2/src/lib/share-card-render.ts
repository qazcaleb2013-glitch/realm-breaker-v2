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
const FONT_SANS = '"Noto Sans TC", "Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif';

export type PhotoSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export interface RenderShareCardInput {
  canvas: HTMLCanvasElement;
  card: ShareCardData;
  options: ShareCardOptions;
  photo?: PhotoSource | null;
  logo?: HTMLImageElement | ImageBitmap | null;
}

let cachedLogoPromise: Promise<HTMLImageElement | null> | null = null;

/** 載入官方白色品牌 SVG 標誌（/rb-logo.svg），失敗時回傳 null 改用向量備援標誌。 */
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

function fontSpec(weight: number, sizePx: number): string {
  return `normal ${weight} ${Math.round(sizePx)}px ${FONT_SANS}`;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  minSize: number,
  maxWidth: number,
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = fontSpec(weight, size);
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
  ctx.shadowColor = `rgba(0, 0, 0, ${opts.shadowAlpha ?? 0.55})`;
  ctx.shadowBlur = opts.shadowBlur ?? 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = opts.shadowOffsetY ?? 4;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** 繪製 cover 裁切的滿版照片背景，加上淡暗色漸層讓白字與橘線清楚。 */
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

  // 淡暗色漸層遮罩，讓白字與橘線在亮背景上依然清晰
  const grad = ctx.createLinearGradient(0, 0, 0, SHARE_CARD_HEIGHT);
  if (layout === "minimal-bar") {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.42)");
    grad.addColorStop(0.2, "rgba(8, 8, 10, 0.08)");
    grad.addColorStop(0.56, "rgba(8, 8, 10, 0.12)");
    grad.addColorStop(0.76, "rgba(8, 8, 10, 0.68)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.88)");
  } else if (layout === "big-number") {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.56)");
    grad.addColorStop(0.35, "rgba(8, 8, 10, 0.46)");
    grad.addColorStop(0.72, "rgba(8, 8, 10, 0.58)");
    grad.addColorStop(1, "rgba(8, 8, 10, 0.82)");
  } else {
    grad.addColorStop(0, "rgba(8, 8, 10, 0.46)");
    grad.addColorStop(0.24, "rgba(8, 8, 10, 0.24)");
    grad.addColorStop(0.52, "rgba(8, 8, 10, 0.34)");
    grad.addColorStop(0.8, "rgba(8, 8, 10, 0.46)");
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

    // 幾何斜線底紋與槓片同心圓暗紋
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
    // 四角精準儀表框線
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

    // 細緻水平儀表刻度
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

  // 極細精準點陣格線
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
 * 繪製參考圖風格的置中字標：白色粗體大寫「REALM」疊在「BREAKER」上方，
 * 左右兩側對稱配置白色小槓鈴圖示（供參考圖版與透明貼紙使用）。
 */
function drawReferenceWordmark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  scale = 1,
): number {
  ctx.save();
  ctx.translate(cx, topY);
  ctx.scale(scale, scale);

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 3;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // 兩行粗體大寫字標：REALM 疊在 BREAKER 上方
  ctx.font = fontSpec(900, 44);
  ctx.fillText("REALM", 0, 22);
  ctx.fillText("BREAKER", 0, 68);

  // 左右兩側小槓鈴圖示（位於兩行文字正中高度）
  const barY = 45;
  const drawMiniBarbellSide = (sign: -1 | 1) => {
    ctx.save();
    ctx.lineWidth = 4;
    ctx.lineCap = "round";

    // 內側短連接桿與外側套筒端
    ctx.beginPath();
    ctx.moveTo(sign * 108, barY);
    ctx.lineTo(sign * 144, barY);
    ctx.stroke();

    // 3 片由內往外遞減的白色圓角小槓片
    const plates = [
      { offset: 112, w: 6, h: 34 },
      { offset: 121, w: 5.5, h: 26 },
      { offset: 129.5, w: 4.5, h: 17 },
    ];
    for (const p of plates) {
      const x = sign === 1 ? p.offset : -(p.offset + p.w);
      roundRectPath(ctx, x, barY - p.h / 2, p.w, p.h, 2);
      ctx.fill();
    }
    ctx.restore();
  };

  drawMiniBarbellSide(-1);
  drawMiniBarbellSide(1);
  ctx.restore();

  return topY + Math.round(98 * scale);
}

/** 繪製橫向精簡品牌標誌（供極簡底列與大數字版使用）。 */
function drawInlineBrandMark(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  centerY: number,
  logo: HTMLImageElement | ImageBitmap | null | undefined,
  size = 56,
) {
  let textX = leftX;
  if (logo) {
    const { width, height } = sourceDimensions(logo);
    if (width > 0 && height > 0) {
      const h = size;
      const w = (width / height) * h;
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = 12;
      ctx.drawImage(logo, leftX, centerY - h / 2, w, h);
      ctx.restore();
      textX = leftX + w + 16;
    }
  } else {
    // 備援小橘色槓鈴符號
    ctx.save();
    ctx.strokeStyle = BRAND_ORANGE;
    ctx.fillStyle = BRAND_ORANGE;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(leftX + 4, centerY);
    ctx.lineTo(leftX + 44, centerY);
    ctx.stroke();
    roundRectPath(ctx, leftX + 8, centerY - 14, 6, 28, 2);
    ctx.fill();
    roundRectPath(ctx, leftX + 34, centerY - 14, 6, 28, 2);
    ctx.fill();
    ctx.restore();
    textX = leftX + 58;
  }

  ctx.font = fontSpec(900, 30);
  drawTextShadowed(ctx, "REALM BREAKER", textX, centerY + 1, {
    align: "left",
    baseline: "middle",
    shadowBlur: 12,
    shadowOffsetY: 2,
  });
}

/**
 * 繪製正面對稱風格的橘色線條槓鈴（貼近參考圖：直橫槓、兩側乾淨大槓片輪廓、無雜亂重疊），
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
    // 清除此片內側先前的後景線條（維持真正透明）
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000000";
    g.beginPath();
    g.ellipse(x, oy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 乾淨的橘色外框線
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

  // === 正面對稱佈局：左端套筒 -> 左側 3 片大槓片 -> 筆直中央橫槓 -> 右側 3 片大槓片 -> 右端卡環與套筒 ===
  // 1. 左端套筒突出（對稱長度）
  drawHorizontalTube(ox - 344, ox - 266, 15, 8.5, "left");

  // 2. 左側 3 片大槓片（間距舒展、線條俐落）
  drawRingPlate(ox - 262, 54, 118, 9, "none");
  drawRingPlate(ox - 224, 54, 118, 9, "none");
  drawRingPlate(ox - 186, 54, 118, 9.5, "collar-hub");

  // 3. 左側內卡環＋筆直水平中央橫槓
  drawHorizontalTube(ox - 186, ox - 154, 21, 8.5, "right");
  drawHorizontalTube(ox - 154, ox + 154, 12, 9, "none");

  // 4. 右側 3 片大槓片（與左側正面對稱）
  drawRingPlate(ox + 186, 54, 118, 9, "none");
  drawRingPlate(ox + 224, 54, 118, 9, "none");
  drawRingPlate(ox + 262, 54, 118, 9.5, "collar-hub");

  // 5. 右端卡環與套筒突出（與左端對稱）
  drawHorizontalTube(ox + 262, ox + 292, 22, 8.5, "right");
  drawHorizontalTube(ox + 290, ox + 344, 15, 8.5, "right");

  // 合上主畫布並加上柔和暗影，確保亮照片背景與透明貼紙都清晰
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
  accent?: boolean;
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

function drawPrPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  align: "center" | "left" | "right" = "center",
) {
  ctx.save();
  ctx.font = fontSpec(900, 26);
  const textW = ctx.measureText(text).width;
  const padX = 24;
  const pillW = textW + padX * 2;
  const pillH = 48;
  const left = align === "center" ? x - pillW / 2 : align === "right" ? x - pillW : x;
  const top = y - pillH / 2;

  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, left, top, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#0a0a0b";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + pillW / 2, y + 1);
  ctx.restore();
}

/** 版型 1：參考圖版（置中 REALM / BREAKER 字標加左右小槓鈴、總噸位、正面橘色線條槓鈴、執行時間、選配數據列）。 */
function renderClassicLayout(
  ctx: CanvasRenderingContext2D,
  card: ShareCardData,
  options: ShareCardOptions,
) {
  const cx = SHARE_CARD_WIDTH / 2;
  const vol = activeVolumeStats(card, options.includeWarmup);
  const tonnageText = formatTonnageKg(vol.tonnageKg);
  const durationText = formatDurationSeconds(card.durationSeconds);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;
  const prSummary = hasPr
    ? `NEW PR · ${card.prRecords[0].exercise} ${formatKgNumber(card.prRecords[0].loadKg)} kg × ${card.prRecords[0].reps}`
    : "";

  // 1. 頂部置中參考圖風格字標：REALM / BREAKER 兩行粗體白字加左右小槓鈴
  const afterLogoY = drawReferenceWordmark(ctx, cx, 176, 1.12);

  // 頂部選配資訊（日期 / 訓練日名稱 / 姓名 / PR 徽章）
  let metaCursorY = afterLogoY + 46;
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 30, 22, 900);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, metaLine, cx, metaCursorY, {
      color: "rgba(255, 255, 255, 0.88)",
      shadowBlur: 12,
    });
    metaCursorY += 48;
  }
  if (hasPr) {
    const pillLabel = prSummary.length <= 26 ? prSummary : "NEW PR 突破紀錄";
    drawPrPill(ctx, cx, metaCursorY + 6, pillLabel, "center");
  }

  // 根據底部選配數據數量微調中段高度，避免重疊或太擠
  const hasExtras = extras.length > 0;
  const shiftUp = hasExtras ? (extras.length > 2 ? -24 : 0) : 6;

  // 2. 總噸位
  const tonnageLabelY = 532 + shiftUp;
  ctx.font = fontSpec(800, 44);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位（含熱身）" : "總噸位", cx, tonnageLabelY, {
    color: "rgba(255, 255, 255, 0.94)",
    shadowBlur: 14,
  });

  const tonnageSize = fitFontSize(ctx, tonnageText, 900, 122, 74, 940);
  ctx.font = fontSpec(900, tonnageSize);
  drawTextShadowed(ctx, tonnageText, cx, tonnageLabelY + 124, {
    color: "#ffffff",
    shadowBlur: 24,
    shadowAlpha: 0.65,
    shadowOffsetY: 6,
  });

  // 3. 中央正面對稱橘色線條槓鈴
  drawOrangeBarbell(ctx, cx, 858 + shiftUp, 0.98);

  // 4. 執行時間
  const timeLabelY = 1110 + shiftUp;
  if (durationText) {
    ctx.font = fontSpec(800, 44);
    drawTextShadowed(ctx, "執行時間", cx, timeLabelY, {
      color: "rgba(255, 255, 255, 0.94)",
      shadowBlur: 14,
    });

    const durSize = fitFontSize(ctx, durationText, 900, 114, 72, 920);
    ctx.font = fontSpec(900, durSize);
    drawTextShadowed(ctx, durationText, cx, timeLabelY + 118, {
      color: "#ffffff",
      shadowBlur: 24,
      shadowAlpha: 0.65,
      shadowOffsetY: 6,
    });
  } else {
    // 沒有時長紀錄時顯示已完成組數，避免中下方空白突兀
    const fallbackLabel = "完成組數";
    const fallbackVal = `${vol.sets} 組 · ${vol.reps} 下`;
    ctx.font = fontSpec(800, 44);
    drawTextShadowed(ctx, fallbackLabel, cx, timeLabelY, { color: "rgba(255, 255, 255, 0.94)" });
    const fbSize = fitFontSize(ctx, fallbackVal, 900, 100, 68, 920);
    ctx.font = fontSpec(900, fbSize);
    drawTextShadowed(ctx, fallbackVal, cx, timeLabelY + 116, { color: "#ffffff", shadowBlur: 24 });
  }

  // 5. 底部選配額外項目（最多 4 格，自動 1 欄或 2×2 網格，安全高於 IG 底部操作區）
  if (hasExtras) {
    const startY = 1412 + (extras.length > 2 ? -18 : 16);
    const cols = extras.length === 1 ? 1 : 2;
    const gridW = 920;
    const gapX = 24;
    const gapY = 20;
    const cellW = cols === 1 ? gridW : (gridW - gapX) / 2;
    const cellH = 114;
    const leftEdge = (SHARE_CARD_WIDTH - gridW) / 2;

    extras.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      // 3 個項目時，最後一個置中跨欄
      const isLoneLast = cols === 2 && idx === extras.length - 1 && extras.length % 2 === 1;
      const x = isLoneLast ? leftEdge : leftEdge + col * (cellW + gapX);
      const w = isLoneLast ? gridW : cellW;
      const y = startY + row * (cellH + gapY);

      if (!options.transparent) {
        ctx.save();
        ctx.fillStyle = "rgba(12, 12, 16, 0.56)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 2;
        roundRectPath(ctx, x, y, w, cellH, 20);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // 透明貼紙模式：用簡潔橘色細線取代底框，貼在限動更俐落
        ctx.save();
        ctx.fillStyle = BRAND_ORANGE;
        roundRectPath(ctx, x + w / 2 - 22, y + 6, 44, 4, 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.font = fontSpec(700, 24);
      drawTextShadowed(ctx, item.label, x + w / 2, y + 40, {
        color: BRAND_ORANGE_BRIGHT,
        shadowBlur: 10,
        shadowOffsetY: 2,
      });

      const valSize = fitFontSize(ctx, item.value, 900, 38, 24, w - 36);
      ctx.font = fontSpec(900, valSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, w - 36), x + w / 2, y + 86, {
        color: "#ffffff",
        shadowBlur: 14,
        shadowOffsetY: 3,
      });
    });
  }
}

/** 版型 2：極簡底部列版（上方大幅留白展現照片，底部精準鐵器儀表列）。 */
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
  const durationText = formatDurationSeconds(card.durationSeconds);
  const extras = collectExtras(card, options);
  const metaLine = buildMetaLine(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 頂部精簡品牌列（保留照片主視覺乾淨）
  drawInlineBrandMark(ctx, padX, 148, logo, 54);
  if (hasPr) {
    drawPrPill(ctx, SHARE_CARD_WIDTH - padX, 148, "NEW PR", "right");
  }

  // 底部資訊列計算高度（3 至 4 項額外數據採 2×2 網格，避免單列擁擠）
  const hasExtras = extras.length > 0;
  const twoRowExtras = extras.length >= 3;
  const barH = !hasExtras ? 286 : twoRowExtras ? 516 : 418;
  const barY = 1768 - barH;

  if (!options.transparent) {
    ctx.save();
    ctx.fillStyle = "rgba(10, 10, 13, 0.78)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, padX - 18, barY, contentW + 36, barH, 28);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 頂部精準橘色裝飾條
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX + 12, barY + (options.transparent ? 4 : 0), 116, 6, 3);
  ctx.fill();
  ctx.restore();

  let curY = barY + 56;

  // 標題列：日期 / 訓練日名稱 / 姓名
  if (metaLine) {
    const metaSize = fitFontSize(ctx, metaLine, 700, 28, 20, contentW - 24);
    ctx.font = fontSpec(700, metaSize);
    drawTextShadowed(ctx, truncateText(ctx, metaLine, contentW - 24), padX + 12, curY, {
      align: "left",
      color: "rgba(255, 255, 255, 0.82)",
      shadowBlur: 10,
    });
    curY += 54;
  } else {
    curY += 12;
  }

  // 主要兩大指標並排：總噸位 ＋ 執行時間
  const colW = contentW / 2;
  ctx.font = fontSpec(700, 26);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位（含熱身）" : "總噸位", padX + 12, curY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });
  const tSize = fitFontSize(ctx, tonnageText, 900, 68, 44, colW - 24);
  ctx.font = fontSpec(900, tSize);
  drawTextShadowed(ctx, tonnageText, padX + 12, curY + 76, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 18,
  });

  // 垂直細分隔線
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + colW, curY - 18);
  ctx.lineTo(padX + colW, curY + 86);
  ctx.stroke();
  ctx.restore();

  const rightColX = padX + colW + 30;
  const secondLabel = durationText ? "執行時間" : "完成組數";
  const secondValue = durationText ?? `${vol.sets} 組 · ${vol.reps} 下`;
  ctx.font = fontSpec(700, 26);
  drawTextShadowed(ctx, secondLabel, rightColX, curY, {
    align: "left",
    color: BRAND_ORANGE_BRIGHT,
    shadowBlur: 10,
  });
  const dSize = fitFontSize(ctx, secondValue, 900, 68, 42, colW - 38);
  ctx.font = fontSpec(900, dSize);
  drawTextShadowed(ctx, secondValue, rightColX, curY + 76, {
    align: "left",
    color: "#ffffff",
    shadowBlur: 18,
  });

  // 額外選配數據列（1 至 2 項單列、3 至 4 項採 2×2 精準網格，確保絕不擁擠）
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

/** 版型 3：大數字版（海報級超大數字＋精準鐵器儀表網格）。 */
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
  const durationText = formatDurationSeconds(card.durationSeconds);
  const extras = collectExtras(card, options);
  const hasPr = options.showPrBadge && card.prRecords.length > 0;

  // 1. 頂部列：左品牌、右日期／PR
  drawInlineBrandMark(ctx, padX, 152, logo, 54);
  if (options.showDate && card.date) {
    ctx.font = fontSpec(800, 28);
    drawTextShadowed(ctx, formatShareDate(card.date), SHARE_CARD_WIDTH - padX, 152, {
      align: "right",
      baseline: "middle",
      color: "rgba(255, 255, 255, 0.8)",
      shadowBlur: 10,
    });
  }

  // 訓練日名稱＋學生姓名＋PR 標籤
  let cursorY = 258;
  const subParts: string[] = [];
  if (options.showDayName && card.dayName) subParts.push(card.dayName);
  if (options.showStudentName && card.studentName) subParts.push(card.studentName);
  if (subParts.length > 0) {
    const titleStr = subParts.join("  ·  ");
    const tSize = fitFontSize(ctx, titleStr, 800, 44, 28, contentW);
    ctx.font = fontSpec(800, tSize);
    drawTextShadowed(ctx, titleStr, padX, cursorY, {
      align: "left",
      color: "#ffffff",
      shadowBlur: 14,
    });
    cursorY += 56;
  }
  if (hasPr) {
    const prText = `NEW PR · ${card.prRecords[0].exercise} ${formatKgNumber(card.prRecords[0].loadKg)} kg × ${card.prRecords[0].reps}`;
    drawPrPill(ctx, padX, cursorY + 12, prText.length <= 28 ? prText : "NEW PR 突破紀錄", "left");
    cursorY += 68;
  }

  // 2. 超大總噸位主角區
  const heroTopY = Math.max(cursorY + 62, 430);
  ctx.font = fontSpec(800, 34);
  drawTextShadowed(ctx, options.includeWarmup ? "總噸位 · 含熱身組" : "總噸位", padX, heroTopY, {
    align: "left",
    color: BRAND_ORANGE,
    shadowBlur: 10,
  });

  const bigNumSize = fitFontSize(ctx, tonnageDigits, 900, 214, 128, contentW);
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
  drawTextShadowed(ctx, "公斤", padX, unitY, {
    align: "left",
    color: "rgba(255, 255, 255, 0.86)",
    shadowBlur: 14,
  });

  // 橘色精準橫條
  const barLineY = unitY + 44;
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, barLineY, 160, 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(padX + 176, barLineY + 3, contentW - 176, 2);
  ctx.restore();

  // 3. 次主角：執行時間（超大粗體）
  const durLabelY = barLineY + 76;
  if (durationText) {
    ctx.font = fontSpec(800, 32);
    drawTextShadowed(ctx, "執行時間", padX, durLabelY, {
      align: "left",
      color: BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
    });
    const dSize = fitFontSize(ctx, durationText, 900, 112, 72, contentW);
    ctx.font = fontSpec(900, dSize);
    drawTextShadowed(ctx, durationText, padX, durLabelY + dSize + 10, {
      align: "left",
      color: "#ffffff",
      shadowBlur: 20,
    });
  } else {
    ctx.font = fontSpec(800, 32);
    drawTextShadowed(ctx, "完成組數", padX, durLabelY, {
      align: "left",
      color: BRAND_ORANGE_BRIGHT,
      shadowBlur: 10,
    });
    ctx.font = fontSpec(900, 96);
    drawTextShadowed(ctx, `${vol.sets} 組 · ${vol.reps} 下`, padX, durLabelY + 108, {
      align: "left",
      color: "#ffffff",
      shadowBlur: 20,
    });
  }

  // 4. 儀表數據格（額外開關項目）
  if (extras.length > 0) {
    const gridStartY = Math.max(durLabelY + 188, 1280);
    const cols = extras.length === 1 ? 1 : 2;
    const gap = 22;
    const cellW = cols === 1 ? contentW : (contentW - gap) / 2;
    const cellH = 148;

    extras.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const isLoneLast = cols === 2 && idx === extras.length - 1 && extras.length % 2 === 1;
      const x = isLoneLast ? padX : padX + col * (cellW + gap);
      const w = isLoneLast ? contentW : cellW;
      const y = gridStartY + row * (cellH + gap);

      if (!options.transparent) {
        ctx.save();
        ctx.fillStyle = "rgba(14, 14, 18, 0.7)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 2;
        roundRectPath(ctx, x, y, w, cellH, 20);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = BRAND_ORANGE;
        roundRectPath(ctx, x, y + 12, 6, cellH - 24, 3);
        ctx.fill();
        ctx.restore();
      }

      const tx = x + 28;
      ctx.font = fontSpec(700, 25);
      drawTextShadowed(ctx, truncateText(ctx, item.label, w - 52), tx, y + 48, {
        align: "left",
        color: "rgba(255, 255, 255, 0.72)",
        shadowBlur: 8,
      });

      const vSize = fitFontSize(ctx, item.value, 900, 44, 26, w - 52);
      ctx.font = fontSpec(900, vSize);
      drawTextShadowed(ctx, truncateText(ctx, item.value, w - 52), tx, y + 108, {
        align: "left",
        color: "#ffffff",
        shadowBlur: 14,
      });
    });
  }

  // 5. 底部小標語與迷你橘色槓鈴線條裝飾
  ctx.save();
  ctx.fillStyle = BRAND_ORANGE;
  roundRectPath(ctx, padX, 1732, 36, 6, 3);
  ctx.fill();
  ctx.restore();

  ctx.font = fontSpec(800, 24);
  drawTextShadowed(ctx, "REALM BREAKER STRENGTH LOG", padX + 52, 1736, {
    align: "left",
    baseline: "middle",
    color: "rgba(255, 255, 255, 0.65)",
    shadowBlur: 8,
  });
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

  // 版型層
  if (options.layout === "minimal-bar") {
    renderMinimalBarLayout(ctx, card, options, logo);
  } else if (options.layout === "big-number") {
    renderBigNumberLayout(ctx, card, options, logo);
  } else {
    renderClassicLayout(ctx, card, options);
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
