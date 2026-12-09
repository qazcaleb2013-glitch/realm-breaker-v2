import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./ui-preview.css";

export const metadata: Metadata = { title: "介面方向預覽", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#111111" };

export default function UiPreviewLayout({ children }: { children: ReactNode }) {
  return <div className="uo-page">{children}</div>;
}
