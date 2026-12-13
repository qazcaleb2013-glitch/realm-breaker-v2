import { describe, expect, it } from "vitest";
import { driveDownloadUrl, drivePreviewUrl, isDriveFileId } from "./drive-embed";

describe("drive-embed", () => {
  it("組裝 preview 嵌入網址", () => {
    expect(drivePreviewUrl("1j6TW0KXZ90zp1m3JwHzH0p5opva7adlC"))
      .toBe("https://drive.google.com/file/d/1j6TW0KXZ90zp1m3JwHzH0p5opva7adlC/preview");
  });

  it("組裝下載網址（usercontent + confirm，跳過掃描確認頁）", () => {
    expect(driveDownloadUrl("abcDEF123_-xyz"))
      .toBe("https://drive.usercontent.google.com/download?id=abcDEF123_-xyz&export=download&confirm=t");
  });

  it("合法 Drive 檔案 ID", () => {
    expect(isDriveFileId("1j6TW0KXZ90zp1m3JwHzH0p5opva7adlC")).toBe(true);
    expect(isDriveFileId("abcDEF123_-xyz")).toBe(true);
  });

  it("擋掉路徑注入、空白與非字串", () => {
    expect(isDriveFileId("../etc/passwd")).toBe(false);
    expect(isDriveFileId("abc/def123456")).toBe(false);
    expect(isDriveFileId("abc def123456")).toBe(false);
    expect(isDriveFileId("")).toBe(false);
    expect(isDriveFileId("short")).toBe(false);
    expect(isDriveFileId(null)).toBe(false);
    expect(isDriveFileId(123456789012)).toBe(false);
  });
});
