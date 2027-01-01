/**
 * 漂浮底部導覽列與安全區的共用間距常數與焦點避讓計算（RB-16）。
 * 與 globals.css 的 :root CSS 變數保持一致：
 * - --rb-nav-h: 60px
 * - --rb-nav-bottom-gap: 18px
 * - --rb-nav-extra-gap: 28px
 * - --rb-above-nav: calc(60px + 18px + safe-area + 12px)
 */
export const FLOAT_NAV_HEIGHT_PX = 60;
export const FLOAT_NAV_BOTTOM_GAP_PX = 18;
export const FLOAT_NAV_EXTRA_GAP_PX = 28;
export const STICKY_BAR_GAP_PX = 12;

export interface FocusScrollParams {
  /** 取得焦點元素的上緣（相對於 viewport top） */
  targetTop: number;
  /** 取得焦點元素的下緣（相對於 viewport top） */
  targetBottom: number;
  /** 頂部固定列下緣（相對於 viewport top） */
  safeTop: number;
  /** 底部漂浮導覽或 sticky/fixed 底部操作列上緣（相對於 viewport top） */
  safeBottom: number;
  /** 元素與上下固定列之間的額外呼吸間隙 */
  gap?: number;
}

/**
 * 計算需要捲動的垂直距離（正值往下捲、負值往上捲、0 表示已完整位於安全區內）。
 * 確保取得焦點的輸入欄不被底部漂浮導覽或頂部頁首遮住。
 */
export function computeFocusScrollDelta({
  targetTop,
  targetBottom,
  safeTop,
  safeBottom,
  gap = 16,
}: FocusScrollParams): number {
  if (safeBottom <= safeTop) return 0;
  const minTop = safeTop + gap;
  const maxBottom = safeBottom - gap;
  if (maxBottom <= minTop) return 0;

  if (targetBottom > maxBottom) {
    const neededDown = targetBottom - maxBottom;
    const maxAllowedDown = Math.max(0, targetTop - minTop);
    return Math.round(Math.min(neededDown, maxAllowedDown));
  }
  if (targetTop < minTop) {
    return Math.round(targetTop - minTop);
  }
  return 0;
}
