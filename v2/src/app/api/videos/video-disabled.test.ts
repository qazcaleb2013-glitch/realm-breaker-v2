import { describe, expect, it, vi } from "vitest";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/**
 * 影片系統總開關關閉時：所有影片 API 在碰登入與資料庫之前就回 403，
 * 不建立新影片紀錄、不動既有資料。auth/db mock 會 throw，證明 guard 先擋下。
 */
vi.mock("@/lib/auth", () => ({
  currentUser: vi.fn(async () => { throw new Error("不該走到登入檢查"); }),
  requireRole: vi.fn(async () => { throw new Error("不該走到登入檢查"); }),
}));
vi.mock("@/lib/db", () => ({
  mutateDb: vi.fn(async () => { throw new Error("不該寫資料庫"); }),
  readDb: vi.fn(async () => { throw new Error("不該讀資料庫"); }),
  newId: (prefix: string) => `${prefix}_test`,
  storageMode: () => "file",
}));
vi.mock("@/lib/push-server", () => ({ pushToUser: vi.fn(async () => undefined) }));

import { GET as listVideos } from "./route";
import { POST as startUpload } from "./start/route";
import { POST as finishUpload } from "./finish/route";
import { DELETE as deleteVideo, GET as getVideo, PATCH as patchVideo } from "./[id]/route";
import { GET as embedVideo } from "./[id]/embed/route";
import { PUT as localUpload } from "./[id]/local/route";
import { DELETE as deleteReview, POST as postReview } from "./[id]/review/route";
import { GET as getVbt, PUT as putVbt } from "./[id]/vbt/route";
import { GET as coachQueue } from "../coach/video-queue/route";
import { GET as studentFeedback, POST as markFeedback } from "../student/video-feedback/route";
import { GET as purgeVideos } from "../cron/purge-videos/route";

const req = (method: string) => new Request("http://x/api/videos", { method });
const ctx = { params: Promise.resolve({ id: "v1" }) } as never;

describe("影片系統關閉（VIDEO_ENABLED=false）", () => {
  it("開關預設關閉", () => {
    expect(VIDEO_ENABLED).toBe(false);
  });

  it.each([
    ["GET /api/videos", () => listVideos(req("GET"))],
    ["POST /api/videos/start", () => startUpload(req("POST"))],
    ["POST /api/videos/finish", () => finishUpload(req("POST"))],
    ["GET /api/videos/[id]", () => getVideo(req("GET"), ctx)],
    ["DELETE /api/videos/[id]", () => deleteVideo(req("DELETE"), ctx)],
    ["PATCH /api/videos/[id]", () => patchVideo(req("PATCH"), ctx)],
    ["GET /api/videos/[id]/embed", () => embedVideo(req("GET"), ctx)],
    ["PUT /api/videos/[id]/local", () => localUpload(req("PUT"), ctx)],
    ["POST /api/videos/[id]/review", () => postReview(req("POST"), ctx)],
    ["DELETE /api/videos/[id]/review", () => deleteReview(req("DELETE"), ctx)],
    ["GET /api/videos/[id]/vbt", () => getVbt(req("GET"), ctx)],
    ["PUT /api/videos/[id]/vbt", () => putVbt(req("PUT"), ctx)],
    ["GET /api/coach/video-queue", () => coachQueue()],
    ["GET /api/student/video-feedback", () => studentFeedback()],
    ["POST /api/student/video-feedback", () => markFeedback(req("POST"))],
  ])("%s 回 403 明確訊息，不碰登入與資料庫", async (_name, call) => {
    const res = await call();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe(VIDEO_DISABLED_MESSAGE);
  });

  it("purge-videos cron 關閉期間不刪任何既有影片", async () => {
    process.env.CRON_SECRET = "test-secret";
    const res = await purgeVideos(new Request("http://x/api/cron/purge-videos", {
      headers: { authorization: "Bearer test-secret" },
    }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ disabled: true, deleted: 0, driveFilesRemoved: 0 });
  });
});
