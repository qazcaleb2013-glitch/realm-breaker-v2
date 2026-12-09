import type { Metadata, Viewport } from "next";
import "./globals.css";
import { RegisterSw } from "@/components/offline-support";
import { PREFS_BOOT } from "@/lib/ui-prefs";

export const metadata: Metadata = {
  title: { default: "力量訓練紀錄", template: "%s · 力量訓練紀錄" },
  description: "今日課表、每組紀錄、進度與教練回饋。",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  // iPhone「加入主畫面」後全螢幕開啟，名稱固定為 Realm Breaker
  appleWebApp: { capable: true, title: "Realm Breaker", statusBarStyle: "default" },
  applicationName: "Realm Breaker",
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0a0a0b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant" suppressHydrationWarning>
      <head>
        {/* 在畫面出現前套用外觀設定，避免先閃一下淺色 */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}<RegisterSw /></body>
    </html>
  );
}
