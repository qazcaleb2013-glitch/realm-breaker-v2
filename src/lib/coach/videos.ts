import type { Database, VideoComment } from "@/lib/domain";

export interface CoachVideoCard {
  setId: string;
  studentId: string;
  studentName: string;
  exercise: string;
  loadKg: number;
  reps: number;
  rpe: number;
  date: string;
  reviewed: boolean;
  mismatch: string | null;
  contentType: string;
  bytes: number;
  comments: VideoComment[];
}

export function listCoachVideos(db: Database, coachId: string): CoachVideoCard[] {
  const students = new Map(
    db.students.filter((student) => student.coachId === coachId).map((student) => [student.id, student.name]),
  );
  return db.setLogs.flatMap((set) => {
    const name = students.get(set.studentId);
    if (!name || !set.video) return [];
    const prescription = db.prescriptions.find((item) => item.id === set.prescriptionId);
    const day = prescription ? db.days.find((item) => item.id === prescription.dayId) : undefined;
    if (!prescription || !day) return [];
    const comments = set.video.comments ?? [];
    return [{
      setId: set.id,
      studentId: set.studentId,
      studentName: name,
      exercise: prescription.exercise,
      loadKg: set.loadKg,
      reps: set.reps,
      rpe: set.rpe,
      date: day.date,
      reviewed: comments.some((comment) => comment.role === "coach"),
      mismatch: set.topCheck && !set.topCheck.consistent ? set.topCheck.message : null,
      contentType: set.video.contentType,
      bytes: set.video.bytes,
      comments,
    }];
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function canReadVideo(
  db: Database,
  user: { role: "student" | "coach"; studentId: string | null; coachId: string | null },
  setId: string,
): boolean {
  const set = db.setLogs.find((item) => item.id === setId && item.video);
  if (!set) return false;
  if (user.role === "student") return user.studentId === set.studentId;
  const student = db.students.find((item) => item.id === set.studentId);
  return Boolean(student && student.coachId === user.coachId);
}

export function addVideoComment(
  db: Database,
  setId: string,
  comment: VideoComment,
): VideoComment[] {
  const set = db.setLogs.find((item) => item.id === setId && item.video);
  if (!set?.video) throw new Error("找不到影片");
  set.video.comments ??= [];
  set.video.comments.push(comment);
  if (comment.role === "coach") set.video.reviewedAt = comment.createdAt;
  return set.video.comments;
}

export interface TopSetReview {
  setId: string;
  date: string;
  exercise: string;
  loadKg: number;
  reps: number;
  rpe: number;
  targetRpe: number;
  hasVideo: boolean;
  speed: string | null;
  rir: string | null;
  /** 自評速度／保留次數與 RPE 對不上時的說明 */
  mismatch: string | null;
  coachCommented: boolean;
}

/** 某位學員一段日期內的頂組（有影片或有速度自評的組），給排下一週課時參考。 */
export function listTopSets(db: Database, studentId: string, from: string, to: string): TopSetReview[] {
  const out: TopSetReview[] = [];
  for (const set of db.setLogs) {
    if (set.studentId !== studentId || (!set.video && !set.topCheck)) continue;
    const prescription = db.prescriptions.find((item) => item.id === set.prescriptionId);
    const day = prescription ? db.days.find((item) => item.id === prescription.dayId) : undefined;
    if (!prescription || !day || day.date < from || day.date > to) continue;
    out.push({
      setId: set.id,
      date: day.date,
      exercise: prescription.exercise,
      loadKg: set.loadKg,
      reps: set.reps,
      rpe: set.rpe,
      targetRpe: prescription.targetRpe,
      hasVideo: Boolean(set.video),
      speed: set.topCheck?.speed ?? null,
      rir: set.topCheck?.rir ?? null,
      mismatch: set.topCheck && !set.topCheck.consistent ? set.topCheck.message : null,
      coachCommented: (set.video?.comments ?? []).some((comment) => comment.role === "coach"),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.exercise.localeCompare(b.exercise, "zh-Hant"));
}
