"use client";

import { flushOutbox, outboxCount } from "@/lib/outbox";
import { flushPendingSets, pendingSetCount } from "@/lib/set-queue";
import { flushVideos, videoQueueCount } from "@/lib/video-queue";
import { VIDEO_ENABLED } from "@/lib/features";

/** 補送所有存在手機、還沒上傳的東西：先組數、再小型資料，最後才傳大的影片。有送出東西就發出 sl2-synced。 */
export async function syncAll(): Promise<number> {
  const sets = await flushPendingSets();
  const small = await flushOutbox();
  // 影片系統關閉期間不主動上傳佇列影片（資料保留在手機，重開後再傳）
  const videos = VIDEO_ENABLED ? await flushVideos() : 0;
  const total = sets + small + videos;
  if (total > 0 && typeof window !== "undefined") window.dispatchEvent(new Event("sl2-synced"));
  return total;
}

/** 手機裡還沒上傳的項目數（組、小型資料、影片）。 */
export function pendingTotal(): number {
  return pendingSetCount() + outboxCount() + (VIDEO_ENABLED ? videoQueueCount() : 0);
}

/** 登出前：如果還有沒上傳的東西，先問清楚（登出後這些資料就拿不回來了）。回傳 true 代表可以登出。 */
export function confirmLogout(): boolean {
  const n = pendingTotal();
  if (n === 0) return true;
  return window.confirm(`還有 ${n} 筆資料還沒上傳（存在這支手機裡）。\n現在登出的話，這些資料會遺失。\n\n建議先連上網路，等它自動上傳完再登出。\n\n仍要登出嗎？`);
}
