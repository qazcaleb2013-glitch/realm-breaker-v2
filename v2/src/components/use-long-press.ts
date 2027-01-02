"use client";

import { useEffect, useRef, useState } from "react";
import {
  createLongPressController,
  DEFAULT_LONG_PRESS_MS,
  DEFAULT_MOVE_TOLERANCE_PX,
  type LongPressController,
} from "@/lib/long-press";

export interface UseLongPressOptions {
  onLongPress: () => void;
  delayMs?: number;
  moveTolerancePx?: number;
  disabled?: boolean;
  /** 手勢直接綁在按鈕上時設 true */
  allowInteractive?: boolean;
}

/**
 * 綁定在動作列上的長按手勢 Hook：
 * - 不妨礙捲動（window/容器 scroll 與手指位移 > 10px 立即取消）
 * - 忽略內部 button / input / select / a 等互動元素
 * - 長按觸發後自動抑制緊接的 click 與系統右鍵／長按選單
 */
export function useLongPress({
  onLongPress,
  delayMs = DEFAULT_LONG_PRESS_MS,
  moveTolerancePx = DEFAULT_MOVE_TOLERANCE_PX,
  disabled = false,
  allowInteractive = false,
}: UseLongPressOptions) {
  const [pressing, setPressing] = useState(false);
  const cbRef = useRef(onLongPress);
  const controllerRef = useRef<LongPressController | null>(null);

  useEffect(() => {
    cbRef.current = onLongPress;
  });

  useEffect(() => {
    const ctrl = createLongPressController({
      onLongPress: () => cbRef.current(),
      delayMs,
      moveTolerancePx,
      disabled,
      allowInteractive,
      onPressingChange: setPressing,
    });
    controllerRef.current = ctrl;

    const onScroll = () => ctrl.onScroll();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      ctrl.cancel();
      if (controllerRef.current === ctrl) controllerRef.current = null;
    };
  }, [delayMs, moveTolerancePx, disabled, allowInteractive]);

  const handlers = {
    onPointerDown: (e: React.PointerEvent) =>
      controllerRef.current?.onPointerDown({
        pointerId: e.pointerId,
        button: e.button,
        clientX: e.clientX,
        clientY: e.clientY,
        target: e.target instanceof Element ? e.target : null,
      }),
    onPointerMove: (e: React.PointerEvent) =>
      controllerRef.current?.onPointerMove({
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
      }),
    onPointerUp: () => controllerRef.current?.onPointerUp(),
    onPointerCancel: () => controllerRef.current?.onPointerCancel(),
    onPointerLeave: () => controllerRef.current?.onPointerLeave(),
    onClickCapture: (e: React.MouseEvent) => {
      controllerRef.current?.onClickCapture(e);
    },
    onContextMenu: (e: React.MouseEvent) => {
      controllerRef.current?.onContextMenu(e);
    },
  };

  return { pressing, handlers };
}
