"use client";

/**
 * 觸感回饋。Android 用 navigator.vibrate；iPhone Safari 沒有震動 API，
 * 但 iOS 18 起點「開關樣式的核取方塊」會有系統觸感，所以用一個看不見的開關代按。
 * 使用者在設定關掉「按鈕震動回饋」（html[data-haptics="0"]）就完全不震。
 */
export type HapticKind = "tap" | "success" | "strong";

const PATTERN: Record<HapticKind, number | number[]> = { tap: 8, success: [30, 50, 60], strong: [60, 60, 120] };

let iosSwitch: HTMLLabelElement | null = null;
function iosTick() {
  try {
    if (!iosSwitch) {
      const label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      iosSwitch = label;
    }
    iosSwitch.click();
  } catch { /* 不支援就算了 */ }
}

export function hapticsOn(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.haptics !== "0";
}

export function haptic(kind: HapticKind = "tap") {
  if (!hapticsOn()) return;
  try {
    if (typeof navigator.vibrate === "function") { navigator.vibrate(PATTERN[kind]); return; }
  } catch { /* 改用 iOS 方式 */ }
  iosTick();
  if (kind !== "tap") setTimeout(iosTick, 110);
  if (kind === "strong") setTimeout(iosTick, 220);
}
