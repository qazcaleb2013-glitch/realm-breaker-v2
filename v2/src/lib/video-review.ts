import type { Database, Video, VideoReview } from "@/lib/types";

/** 教練回饋時可以一鍵點選的常見問題。 */
export const ISSUE_PRESETS = [
  "深度不足", "膝蓋內夾", "下背圓掉", "槓路偏移", "重心前移", "起槓太快鬆掉",
  "鎖定不完整", "核心沒撐住", "腳掌離地", "速度不穩", "握距／站距要調",
] as const;

const MAX_ISSUES = 8;
const MAX_ISSUE_LEN = 30;
const MAX_COMMENT = 500;

/** 檢查教練送來的回饋；錯了回傳錯誤訊息字串。 */
export function parseReview(body: unknown): { verdict: VideoReview["verdict"]; issues: string[]; comment: string } | string {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.verdict !== "good" && b.verdict !== "fix") return "請選「動作 OK」或「需要修正」";
  const raw = Array.isArray(b.issues) ? b.issues : [];
  const issues = [...new Set(raw.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))];
  if (issues.length > MAX_ISSUES) return `問題最多選 ${MAX_ISSUES} 個`;
  if (issues.some((x) => x.length > MAX_ISSUE_LEN)) return `每個問題最多 ${MAX_ISSUE_LEN} 字`;
  const comment = typeof b.comment === "string" ? b.comment.trim() : "";
  if (comment.length > MAX_COMMENT) return `說明最多 ${MAX_COMMENT} 字`;
  if (b.verdict === "fix" && !issues.length && !comment) return "需要修正時，請點選問題或寫一句說明";
  return { verdict: b.verdict, issues: b.verdict === "good" ? [] : issues, comment };
}

export interface FeedbackItem {
  videoId: string;
  exercise: string;
  date: string;
  note: string;
  verdict: VideoReview["verdict"];
  issues: string[];
  comment: string;
  coachName: string;
  at: string;
}

const toItem = (v: Video & { review: VideoReview }): FeedbackItem => ({
  videoId: v.id, exercise: v.exercise, date: v.date, note: v.note,
  verdict: v.review.verdict, issues: v.review.issues, comment: v.review.comment, coachName: v.review.coachName, at: v.review.at,
});
const reviewed = (v: Video): v is Video & { review: VideoReview } => !!v.review && v.status === "ready";

/** 學員還沒看過的教練影片回饋（最新在前）。 */
export function unseenFeedback(db: Database, studentId: string): FeedbackItem[] {
  return db.videos.filter((v) => v.studentId === studentId && reviewed(v) && !v.review!.seenAt)
    .map((v) => toItem(v as Video & { review: VideoReview }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** 這個動作最近一次「需要修正」的回饋（看過的也算），在 days 天內才回傳。練到這個動作時提醒。 */
export function latestFixFor(db: Database, studentId: string, exercise: string, today: string, days = 28): FeedbackItem | null {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400e3).toISOString().slice(0, 10);
  const name = exercise.trim();
  const hits = db.videos.filter((v) => v.studentId === studentId && reviewed(v) && v.exercise.trim() === name && v.date >= since && v.date <= today)
    .sort((a, b) => b.review!.at.localeCompare(a.review!.at));
  const last = hits[0];
  return last && last.review!.verdict === "fix" ? toItem(last as Video & { review: VideoReview }) : null;
}

/** 學員按「知道了」：把這幾支影片的回饋標成看過。回傳標了幾支。 */
export function markFeedbackSeen(db: Database, studentId: string, ids: string[], now: string): number {
  let n = 0;
  for (const v of db.videos) {
    if (v.studentId === studentId && ids.includes(v.id) && v.review && !v.review.seenAt) { v.review.seenAt = now; n++; }
  }
  return n;
}
