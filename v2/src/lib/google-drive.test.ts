import { describe, expect, it } from "vitest";
import { contentDisposition } from "./google-drive";

describe("contentDisposition", () => {
  it("中文檔名用 filename* 保留，ASCII 後備名稱不會壞掉", () => {
    const h = contentDisposition("2026-11-30_背蹲.mp4");
    expect(h).toContain("attachment;");
    expect(h).toContain("filename*=UTF-8''2026-11-30_%E8%83%8C%E8%B9%B2.mp4");
    expect(h).toContain('filename="2026-11-30___.mp4"');
  });
});
