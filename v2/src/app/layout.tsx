import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PREFS_BOOT } from "@/lib/ui-prefs";

export const metadata: Metadata = {
  title: { default: "力量訓練紀錄", template: "%s · 力量訓練紀錄" },
  description: "今日課表、每組紀錄、進度與教練回饋。",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant" suppressHydrationWarning>
      <head>
        {/* 在畫面出現前套用外觀設定，避免先閃一下淺色 */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
