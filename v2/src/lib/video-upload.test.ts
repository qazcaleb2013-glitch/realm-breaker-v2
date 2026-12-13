import { afterEach, describe, expect, it, vi } from "vitest";
import { captureVideoMeta, chunkRanges, parseResumeOffset, putWithProgress, uploadResumable, UploadHttpError, UploadNetworkError } from "./video-upload";

interface FakeResponse {
  status: number;
  text?: string;
  range?: string | null;
  /** 送出後先回報的進度 bytes（模擬傳到一半） */
  progressLoaded?: number;
  /** true＝送出後完全沒回應（模擬連線卡住） */
  hang?: boolean;
  /** true＝送出後直接網路錯誤 */
  networkError?: boolean;
}

class FakeXHR {
  static queue: FakeResponse[] = [];
  static requests: { headers: Record<string, string>; bodySize: number }[] = [];
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  timeout = 0;
  status = 0;
  responseText = "";
  private headers: Record<string, string> = {};
  private range: string | null = null;
  open() { /* noop */ }
  setRequestHeader(k: string, v: string) { this.headers[k.toLowerCase()] = v; }
  getResponseHeader(k: string) { return k.toLowerCase() === "range" ? this.range : null; }
  abort() { this.onabort?.(); }
  send(body: Blob) {
    FakeXHR.requests.push({ headers: { ...this.headers }, bodySize: body.size });
    const r = FakeXHR.queue.shift() ?? { status: 200, text: "{}" };
    if (r.hang) return;
    queueMicrotask(() => {
      if (r.networkError) { this.onerror?.(); return; }
      if (r.progressLoaded !== undefined) {
        this.upload.onprogress?.({ lengthComputable: true, loaded: r.progressLoaded, total: body.size });
      } else if (body.size > 0) {
        this.upload.onprogress?.({ lengthComputable: true, loaded: body.size, total: body.size });
      }
      this.status = r.status;
      this.responseText = r.text ?? "";
      this.range = r.range ?? null;
      this.onload?.();
    });
  }
}

function stubXhr(responses: FakeResponse[]) {
  FakeXHR.queue = [...responses];
  FakeXHR.requests = [];
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
}

afterEach(() => vi.unstubAllGlobals());

describe("captureVideoMeta 影片綁組號", () => {
  it("已完成第 2 組補傳影片，meta 保留 prescriptionId 與 setNo=2", () => {
    expect(captureVideoMeta({ prescriptionId: "rx-squat", setNo: 2 })).toEqual({
      studentId: undefined,
      prescriptionId: "rx-squat",
      exercise: "",
      note: "",
      topSet: false,
      setNo: 2,
    });
  });

  it("剪輯上傳覆寫備註與 Top set 時仍保留組號", () => {
    expect(captureVideoMeta(
      { prescriptionId: "rx-squat", setNo: 1, defaultTop: true },
      { note: "頂組 105kg", topSet: true },
    )).toMatchObject({ prescriptionId: "rx-squat", setNo: 1, note: "頂組 105kg", topSet: true });
  });
});

describe("chunkRanges", () => {
  it("10MB 以 8MB 切成兩段", () => {
    expect(chunkRanges(10 * 1024 * 1024, 8 * 1024 * 1024)).toEqual([
      { start: 0, end: 8 * 1024 * 1024 },
      { start: 8 * 1024 * 1024, end: 10 * 1024 * 1024 },
    ]);
  });
  it("續傳從 offset 開始切", () => {
    expect(chunkRanges(100, 40, 50)).toEqual([{ start: 50, end: 90 }, { start: 90, end: 100 }]);
  });
  it("空檔案沒有段", () => {
    expect(chunkRanges(0, 40)).toEqual([]);
  });
});

describe("parseResumeOffset", () => {
  it("bytes=0-8388607 → 下一個 offset 8388608", () => {
    expect(parseResumeOffset("bytes=0-8388607")).toBe(8388608);
  });
  it("沒有 header 回 null", () => {
    expect(parseResumeOffset(null)).toBeNull();
    expect(parseResumeOffset("")).toBeNull();
  });
});

describe("uploadResumable", () => {
  it("分段傳：308 帶 Range 續傳，最後一段 200 回 JSON", async () => {
    stubXhr([
      { status: 308, range: "bytes=0-3" },
      { status: 308, range: "bytes=0-7" },
      { status: 200, text: JSON.stringify({ id: "drive123" }) },
    ]);
    const pcts: number[] = [];
    const text = await uploadResumable("https://drive.example/up", new Blob(["0123456789"]), "video/mp4",
      (p) => pcts.push(p), { chunkBytes: 4 });
    expect(JSON.parse(text).id).toBe("drive123");
    expect(FakeXHR.requests.map((r) => r.headers["content-range"])).toEqual([
      "bytes 0-3/10",
      "bytes 4-7/10",
      "bytes 8-9/10",
    ]);
    expect(pcts[pcts.length - 1]).toBe(100);
  });

  it("段失敗先查詢已收量，從 Drive 回報的 offset 續傳", async () => {
    stubXhr([
      { status: 0, networkError: true },
      { status: 308, range: "bytes=0-5" }, // 查詢：Drive 已收到 6 bytes
      { status: 201, text: JSON.stringify({ id: "drive456" }) },
    ]);
    const text = await uploadResumable("https://drive.example/up", new Blob(["0123456789"]), "video/mp4",
      () => undefined, { chunkBytes: 4, retryBaseMs: 1 });
    expect(JSON.parse(text).id).toBe("drive456");
    expect(FakeXHR.requests.map((r) => r.headers["content-range"])).toEqual([
      "bytes 0-3/10",
      "bytes */10",
      "bytes 6-9/10",
    ]);
  });

  it("連線卡住（無進度）超過停滯時間就中斷，丟 UploadNetworkError", async () => {
    stubXhr([{ status: 0, hang: true }, { status: 0, hang: true }, { status: 0, hang: true }, { status: 0, hang: true }]);
    await expect(uploadResumable("https://drive.example/up", new Blob(["0123456789"]), "video/mp4",
      () => undefined, { chunkBytes: 4, stallMs: 20, maxRetries: 0 })).rejects.toBeInstanceOf(UploadNetworkError);
  });

  it("伺服器明確拒絕（403）丟 UploadHttpError，不重試", async () => {
    stubXhr([{ status: 403 }]);
    await expect(uploadResumable("https://drive.example/up", new Blob(["0123"]), "video/mp4",
      () => undefined, { chunkBytes: 4 })).rejects.toBeInstanceOf(UploadHttpError);
    expect(FakeXHR.requests).toHaveLength(1);
  });
});

describe("putWithProgress", () => {
  it("卡住不動會被停滯偵測中斷", async () => {
    stubXhr([{ status: 0, hang: true }]);
    await expect(putWithProgress("https://example/up", new Blob(["0123"]), "video/mp4",
      () => undefined, { stallMs: 20 })).rejects.toBeInstanceOf(UploadNetworkError);
  });

  it("正常完成回傳回應文字、進度到 100", async () => {
    stubXhr([{ status: 200, text: "ok" }]);
    const pcts: number[] = [];
    await expect(putWithProgress("https://example/up", new Blob(["0123"]), "video/mp4",
      (p) => pcts.push(p))).resolves.toBe("ok");
    expect(pcts[pcts.length - 1]).toBe(100);
  });
});
