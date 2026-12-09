import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./login-preview.css";

export const metadata: Metadata = {
  title: "登入範本預覽",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

export default function LoginPreviewLayout({ children }: { children: ReactNode }) {
  return <div className="lp-shell">{children}</div>;
}
