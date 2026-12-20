import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // 每次部署一個版本號：手機裡存的舊資料只給同一版程式用，換版後不會拿舊格式的資料來畫新畫面
  env: { NEXT_PUBLIC_BUILD_ID: (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 12) },
  async headers() {
    return [
      // service worker 不能被快取，才能即時更新
      { source: "/sw.js", headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      ] },
    ];
  },
  turbopack: { root: path.resolve(__dirname) },
};

export default nextConfig;
