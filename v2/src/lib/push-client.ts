"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/client";

/**
 * 休息結束推播（手機端）。iPhone 需要 iOS 16.4 以上、而且要從「主畫面圖示」打開 App 才能開啟；
 * Android Chrome 直接可以。開了之後，輔助項休息倒數結束時，螢幕關著也會跳通知。
 */
const FLAG = "sl2_push_rest";
const EVENT = "sl2-push";

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
function enabledNow(): boolean {
  try { return pushSupported() && Notification.permission === "granted" && window.localStorage.getItem(FLAG) === "1"; } catch { return false; }
}
function subscribe(cb: () => void) { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); }
/** null = 這支手機不支援；true/false = 有沒有開。 */
export function useRestPush(): boolean | null {
  return useSyncExternalStore(subscribe, () => (pushSupported() ? enabledNow() : null), () => false);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
const standalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;

/** 開啟。回傳空字串代表成功，否則是給使用者看的原因。 */
export async function enableRestPush(): Promise<string> {
  if (!pushSupported()) {
    return isIos() && !standalone() ? "iPhone 要先把 App 加到主畫面（Safari 分享 → 加入主畫面），再從主畫面圖示打開，才能開啟通知。" : "這支手機的瀏覽器不支援通知。";
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "通知被拒絕了。要到手機的「設定 → 通知」把這個 App 打開。" : "沒有允許通知。";
  try {
    const reg = await navigator.serviceWorker.ready;
    const { publicKey } = await api<{ publicKey: string }>("/api/push");
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
    await api("/api/push", { body: { subscription: sub.toJSON() } });
    window.localStorage.setItem(FLAG, "1");
    window.dispatchEvent(new Event(EVENT));
    return "";
  } catch {
    return "開啟失敗，請確認有網路後再試一次。";
  }
}

export async function disableRestPush(): Promise<void> {
  try {
    window.localStorage.removeItem(FLAG);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => undefined); await sub.unsubscribe(); }
  } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

const send = (method: "POST" | "DELETE", body: unknown) =>
  fetch("/api/push/rest", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => undefined);

/** 排程「休息結束」推播（沒開通知就什麼都不做）。 */
export function scheduleRestPush(secs: number, token: string) {
  if (!enabledNow() || secs < 3) return;
  void send("POST", { secs: Math.min(285, Math.round(secs)), token });
}
export function cancelRestPush(token: string) {
  if (!enabledNow()) return;
  void send("DELETE", { token });
}
