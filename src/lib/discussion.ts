/** 問題討論：每位學員一條討論串，學生發問、教練回覆。純函式，寫入由呼叫端的 updateDb 包住。 */
import { randomUUID } from "node:crypto";
import type { Database, DiscussionMessage, Role } from "@/lib/domain";

export const DISCUSSION_TEXT_LIMIT = 1000;

export interface DiscussionItem extends DiscussionMessage {
  /** 關聯課的說明，例如「11/6 第 2 堂」。 */
  dayLabel: string | null;
}

export interface DiscussionPayload {
  studentId: string;
  messages: DiscussionItem[];
  /** 學生發問後教練還沒回覆的則數 */
  unanswered: number;
  /** 對方還沒讀的則數（以讀取者的角度） */
  unread: number;
}

function messagesOf(db: Database, studentId: string): DiscussionMessage[] {
  return (db.discussions ?? [])
    .filter((message) => message.studentId === studentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** 學生最後一則發問之後，教練沒有再回覆的學生訊息數。 */
export function unansweredCount(db: Database, studentId: string): number {
  const all = messagesOf(db, studentId);
  let lastCoach = -1;
  all.forEach((message, index) => {
    if (message.authorRole === "coach") lastCoach = index;
  });
  return all.filter((message, index) => message.authorRole === "student" && index > lastCoach).length;
}

/** 對方寫的、這個角色還沒讀的訊息數。 */
export function unreadCount(db: Database, studentId: string, reader: Role): number {
  return messagesOf(db, studentId).filter((message) => message.authorRole !== reader && !message.readAt).length;
}

function dayLabel(db: Database, dayId: string | null | undefined): string | null {
  const day = dayId ? db.days.find((item) => item.id === dayId) : undefined;
  if (!day) return null;
  const [, month, date] = day.date.split("-").map(Number);
  return `${month}/${date} 第 ${day.dayNo} 堂`;
}

export function buildDiscussion(db: Database, studentId: string, reader: Role): DiscussionPayload {
  const messages = messagesOf(db, studentId).map((message) => ({ ...message, dayLabel: dayLabel(db, message.dayId) }));
  return { studentId, messages, unanswered: unansweredCount(db, studentId), unread: unreadCount(db, studentId, reader) };
}

/** 把對方的訊息標為已讀。 */
export function markDiscussionRead(db: Database, studentId: string, reader: Role, now = new Date()): void {
  for (const message of db.discussions ?? []) {
    if (message.studentId === studentId && message.authorRole !== reader && !message.readAt) {
      message.readAt = now.toISOString();
    }
  }
}

export interface PostInput {
  studentId: string;
  authorRole: Role;
  authorName: string;
  text: string;
  dayId?: string | null;
  exercise?: string | null;
}

export function postDiscussionMessage(db: Database, input: PostInput, now = new Date()): DiscussionMessage {
  const text = input.text.trim();
  if (!text) throw new Error("請輸入內容");
  if (text.length > DISCUSSION_TEXT_LIMIT) throw new Error(`內容請少於 ${DISCUSSION_TEXT_LIMIT} 字`);
  const dayId = input.dayId || null;
  if (dayId) {
    const day = db.days.find((item) => item.id === dayId);
    if (!day || day.studentId !== input.studentId) throw new Error("找不到這一堂");
  }
  const exercise = input.exercise?.trim().slice(0, 80) || null;
  const message: DiscussionMessage = {
    id: `msg-${randomUUID()}`,
    studentId: input.studentId,
    authorRole: input.authorRole,
    authorName: input.authorName,
    text,
    dayId,
    exercise,
    createdAt: now.toISOString(),
    readAt: null,
  };
  db.discussions = [...(db.discussions ?? []), message];
  return message;
}
