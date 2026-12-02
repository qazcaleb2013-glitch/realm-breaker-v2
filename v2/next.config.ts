import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // 新聞檔是動態路徑讀取，Vercel 打包時要明確包進去
  outputFileTracingIncludes: {
    "/api/news": ["./data/news.json"],
  },
  turbopack: { root: path.resolve(__dirname) },
};

export default nextConfig;
