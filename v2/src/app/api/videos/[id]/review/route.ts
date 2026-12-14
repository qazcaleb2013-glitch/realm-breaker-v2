import { after, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { mutateDb } from "@/lib/db";
import { fail, jsonBody } from "@/lib/http";
import { pushToUser } from "@/lib/push-server";
import { parseReview } from "@/lib/video-review";
import { canAccessStudent } from "@/lib/videos";
import { VIDEO_DISABLED_MESSAGE, VIDEO_ENABLED } from "@/lib/features";

/** 教練看完影片給回饋：動作 OK／需要修正（問題＋說明）。學員今天頁會跳提醒，有開通知的話也推播。 */
export async function POST(req: Request, ctx: RouteContext<"/api/videos/[id]/review">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const parsed = parseReview(await jsonBody(req));
  if (typeof parsed === "string") return fail(parsed);
  const coach = gate.user;
  const res = await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v || !canAccessStudent(db, coach, v.studentId)) return null;
    const coachName = db.coaches.find((c) => c.id === coach.profileId)?.name || "教練";
    v.review = { ...parsed, coachName, at: new Date().toISOString(), seenAt: null };
    const userId = db.users.find((u) => u.role === "student" && u.profileId === v.studentId)?.id ?? null;
    return { review: v.review, exercise: v.exercise, userId };
  });
  if (!res) return fail("找不到這支影片或沒有權限", 404);
  if (res.userId) {
    const origin = appOrigin(req);
    const subject = origin.startsWith("https://") ? origin : "mailto:noreply@example.com";
    const r = res.review;
    const body = r.verdict === "good"
      ? `${res.exercise}：動作 OK 👍${r.comment ? `　${r.comment}` : ""}`
      : `${res.exercise}：${[...r.issues, r.comment].filter(Boolean).join("、")}`;
    const userId = res.userId;
    after(async () => { try { await pushToUser(userId, { title: "🎥 教練看了你的影片", body: body.slice(0, 160), tag: `review-${id}`, url: "/student" }, subject, 86400); } catch { /* 推播失敗不影響回饋 */ } });
  }
  return NextResponse.json({ ok: true, review: res.review });
}

/** 收回回饋。 */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/videos/[id]/review">) {
  if (!VIDEO_ENABLED) return fail(VIDEO_DISABLED_MESSAGE, 403);
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  const { id } = await ctx.params;
  const ok = await mutateDb((db) => {
    const v = db.videos.find((x) => x.id === id);
    if (!v || !canAccessStudent(db, gate.user, v.studentId)) return false;
    v.review = null;
    return true;
  });
  return ok ? NextResponse.json({ ok: true }) : fail("找不到這支影片或沒有權限", 404);
}
