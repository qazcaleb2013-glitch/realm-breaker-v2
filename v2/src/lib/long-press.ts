/**
 * 教練端長按手勢狀態機（框架無關，方便在 Node 環境以假計時器完整測試）：
 * - 按住約 400ms 觸發回呼，支援時透過 navigator.vibrate 提供短震動回饋
 * - 捲動移動超過容許距離、pointercancel、pointerleave、scroll 或提前放開皆立即取消
 * - 內部互動元件（button / a / input / select / textarea / label / [role="button"] / [data-no-long-press]）不攔截
 * - 觸發長按後短暫吞掉緊接而來的 click 與 contextmenu，避免誤觸原本點擊或系統選單
 */

export const DEFAULT_LONG_PRESS_MS = 400;
export const DEFAULT_MOVE_TOLERANCE_PX = 10;
export const DEFAULT_CLICK_SUPPRESS_MS = 500;

export interface LongPressTargetLike {
  closest?: (selector: string) => unknown;
}

export interface LongPressPointerEventLike {
  pointerId?: number;
  button?: number;
  clientX: number;
  clientY: number;
  target?: LongPressTargetLike | null;
}

export interface LongPressPreventableEventLike {
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface LongPressOptions {
  onLongPress: () => void;
  delayMs?: number;
  moveTolerancePx?: number;
  clickSuppressMs?: number;
  disabled?: boolean;
  /** 綁在按鈕本身時要開：預設按到 button 等互動元件不算長按 */
  allowInteractive?: boolean;
  onPressingChange?: (pressing: boolean) => void;
  vibrate?: (pattern: number | number[]) => void;
  now?: () => number;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [contenteditable="true"], [data-no-long-press="true"]';

export function isInteractiveTarget(target: LongPressTargetLike | null | undefined): boolean {
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(target.closest(INTERACTIVE_SELECTOR));
}

function defaultVibrate(pattern: number | number[]) {
  if (typeof document !== "undefined" && document.documentElement.dataset.haptics === "0") {
    return;
  }
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // 部分瀏覽器限制震動 API，略過即可
  }
}

export interface LongPressController {
  onPointerDown: (e: LongPressPointerEventLike) => void;
  onPointerMove: (e: LongPressPointerEventLike) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onScroll: () => void;
  onClickCapture: (e: LongPressPreventableEventLike) => boolean;
  onContextMenu: (e: LongPressPreventableEventLike) => boolean;
  cancel: () => void;
  isPressing: () => boolean;
}

export function createLongPressController(options: LongPressOptions): LongPressController {
  const delayMs = options.delayMs ?? DEFAULT_LONG_PRESS_MS;
  const moveTolerancePx = options.moveTolerancePx ?? DEFAULT_MOVE_TOLERANCE_PX;
  const clickSuppressMs = options.clickSuppressMs ?? DEFAULT_CLICK_SUPPRESS_MS;
  const vibrate = options.vibrate ?? defaultVibrate;
  const now = options.now ?? (() => Date.now());

  let timer: ReturnType<typeof setTimeout> | null = null;
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let pressing = false;
  let suppressUntil = 0;

  const setPressing = (next: boolean) => {
    if (pressing === next) return;
    pressing = next;
    options.onPressingChange?.(next);
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const cancel = () => {
    clearTimer();
    activePointerId = null;
    setPressing(false);
  };

  const onPointerDown = (e: LongPressPointerEventLike) => {
    if (options.disabled) return;
    // 滑鼠僅允許主鍵（左鍵），觸控與手寫筆 button 為 0 或 undefined
    if (typeof e.button === "number" && e.button !== 0) return;
    if (!options.allowInteractive && isInteractiveTarget(e.target)) return;

    cancel();
    activePointerId = e.pointerId ?? 0;
    startX = e.clientX;
    startY = e.clientY;
    setPressing(true);

    timer = setTimeout(() => {
      timer = null;
      activePointerId = null;
      setPressing(false);
      suppressUntil = now() + clickSuppressMs;
      vibrate(15);
      options.onLongPress();
    }, delayMs);
  };

  const onPointerMove = (e: LongPressPointerEventLike) => {
    if (timer === null) return;
    if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > moveTolerancePx) {
      cancel();
    }
  };

  const onPointerUp = () => {
    cancel();
  };

  const onPointerCancel = () => {
    cancel();
  };

  const onPointerLeave = () => {
    cancel();
  };

  const onScroll = () => {
    if (timer !== null) {
      cancel();
    }
  };

  const shouldSuppress = () => suppressUntil > 0 && now() <= suppressUntil;

  const onClickCapture = (e: LongPressPreventableEventLike): boolean => {
    if (!shouldSuppress()) return false;
    suppressUntil = 0;
    e.preventDefault?.();
    e.stopPropagation?.();
    return true;
  };

  const onContextMenu = (e: LongPressPreventableEventLike): boolean => {
    if (!pressing && !shouldSuppress()) return false;
    e.preventDefault?.();
    e.stopPropagation?.();
    return true;
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onScroll,
    onClickCapture,
    onContextMenu,
    cancel,
    isPressing: () => pressing,
  };
}
