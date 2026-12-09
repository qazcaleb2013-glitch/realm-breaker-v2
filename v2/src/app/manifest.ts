import type { MetadataRoute } from "next";

/** 「加到主畫面」時的 App 設定：全螢幕、名稱與圖示。 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Realm Breaker",
    short_name: "Realm Breaker",
    description: "今日課表、每組紀錄、進度與教練回饋。",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fafaf8",
    theme_color: "#ffffff",
    lang: "zh-Hant",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
