import type { RuleId, VolumeMode } from "@/lib/rules/engine";
import type { ScheduleFormatReport } from "@/lib/schedule-format";
import type { LiftRpeProfile, RirKey, RpeVerdict, SpeedKey } from "@/lib/rpe-profile";

export type Role = "student" | "coach";
export type { VolumeMode };
export type Phase =
  | "gpp_bridge"
  | "high_volume"
  | "strength_completion"
  | "base_strength"
  | "peak";
export type Scheme = "standard" | "3mrs";

export type AdjustmentStatus =
  | "applied"
  | "pending_review"
  | "rejected_by_student"
  | "coach_approved"
  | "coach_overridden";

export interface User {
  id: string;
  email: string;
  password: string;
  role: Role;
  name: string;
  studentId: string | null;
  coachId: string | null;
}

export interface Student {
  id: string;
  name: string;
  coachId: string;
  trainingAgeMonths: number;
  bodyweightKgBaseline: number;
  progressionRule: "B";
  active: boolean;
  /** 匯入歷史的說明（例如日期為推估） */
  historyNote?: string;
  /** 學員自填基本資料。全螢幕填寫表只自動出現一次，之後到設定頁修改。 */
  profile?: StudentProfile;
  /**
   * 基本資料全螢幕已出現過（看過、關掉、稍後，或部分填完離開）。
   * 寫在學員上、不放進 profile，避免蓋掉尚未存檔時的預填。之後登入不再自動跳出。
   */
  profileOnboardingSeenAt?: string | null;
  /**
   * 這位學員的 Google 試算表 ID。選填；舊資料檔可能沒有。
   * 生產環境 Blob 已寫好。讀取時只補空白欄位，不覆蓋既有值。
   */
  spreadsheetId?: string;
  /** 試算表編輯網址（https://docs.google.com/spreadsheets/d/…/edit）。選填。 */
  sheetUrl?: string;
  /**
   * 連結的 Google 試算表課表。同步只讀分頁「本週」。
   * spreadsheetId／sheetUrl 仍是開啟試算表用；sheet 記同步狀態。
   */
  sheet?: StudentSheetLink;
  /** 教練提醒：顯示在學生課表最上方，直到教練修改或清除 */
  coachNote?: CoachNote;
  /** 個人 RPE 量表（蹲／推／拉各一份）。沒有就用該動作預設。 */
  rpeProfiles?: Partial<Record<MainLift, LiftRpeProfile>>;
}

export interface CoachNote {
  text: string;
  updatedAt: string;
}

export interface StudentSheetLink {
  spreadsheetId: string;
  /** 課表分頁。App 固定讀「本週」，不讀舊的週期分頁名稱。 */
  tab: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** 最近一次同步時檢查的課表格式（是否為標準格式、哪裡要整理）。舊資料沒有。 */
  format?: ScheduleFormatReport;
}

/** 處方在試算表上的位置（寫回用）。row 從 1 起；欄號從 0 起，-1 表示不寫。 */
export interface SheetCells {
  row: number;
  actualCol: number;
  lastLoadCol: number;
  lastRpeCol: number;
}

export interface LiftStandard {
  /** 1RM／PR（kg） */
  prKg: number | null;
  /** 3 次組穩態重量（kg） */
  set3Kg: number | null;
  /** 5 次組穩態重量（kg） */
  set5Kg: number | null;
}

export interface StudentProfile {
  heightCm: number | null;
  bodyweightKg: number | null;
  trainingYears: number | null;
  /** 工作類型（久坐／站立／體力勞動／輪班／其他：自填） */
  workType: string;
  trainingHistory: string;
  injuryHistory: string;
  /** 量級，例如 83。不是必填。 */
  weightClass?: string;
  squat: LiftStandard;
  bench: LiftStandard;
  deadlift: LiftStandard;
  /** 學員按下儲存的時間；null 表示尚未儲存過（可能僅為預填） */
  savedAt: string | null;
  /**
   * 必填基本資料曾一次齊全並成功儲存的時間。
   * 一旦寫入，登入與進站都不再自動跳出填寫表（之後到設定頁修改）。
   * 舊資料可能沒有此欄；必填已齊全時視為已完成。
   */
  completedAt?: string | null;
}

export interface Coach {
  id: string;
  name: string;
}

export interface TrainingDay {
  id: string;
  studentId: string;
  coachId: string;
  date: string;
  blockName: string;
  phase: Phase;
  weekNo: number;
  dayNo: number;
  isD2Day: boolean;
  earlyStopAcceptedIds: string[];
  /** 來自試算表的課：例如 "w6d5" */
  sheetKey?: string;
  /** 學生這一天的備註。舊資料沒有。 */
  studentNote?: string;
  /** 教練對這一天的回覆。舊資料沒有。 */
  coachReply?: string;
}

export interface Prescription {
  id: string;
  dayId: string;
  studentId: string;
  exercise: string;
  cue: string;
  order: number;
  isMainLift: boolean;
  /** 動作級別：1 主項、2 輔助、3 單關節。試算表底色優先，沒有就用名稱推測。 */
  tier?: 1 | 2 | 3;
  defaultSets: number;
  reps: number;
  loadRangeMinKg: number;
  loadRangeMaxKg: number;
  maxExtraSets: number;
  /** anchored：組數固定。capacity：defaultSets 為最少組數。 */
  volumeMode: VolumeMode;
  scheme: Scheme;
  targetRpe: number;
  plannedLoadKg: number;
  previousLoadKg: number | null;
  /** 試算表「上次RPE」。沒有就不填。 */
  previousRpe?: number | null;
  /** true 代表上次重量來自試算表欄，優先於資料庫歷史。 */
  previousFromSheet?: boolean;
  /** 來自試算表的處方：寫回實際重量的位置 */
  sheet?: SheetCells;
  /** 有寫才存。舊資料沒有這個欄位，畫面用 exerciseCategory 推。 */
  category?: "main" | "accessory" | "isolation";
}

export interface VideoComment {
  id: string;
  authorId: string;
  authorName: string;
  role: "student" | "coach";
  text: string;
  createdAt: string;
}

export interface SetLog {
  id: string;
  prescriptionId: string;
  studentId: string;
  setNo: number;
  isWorkingSet: boolean;
  loadKg: number;
  reps: number;
  rpe: number;
  qualityOk: boolean | null;
  note: string;
  completedAt: string;
  /** 頂組速度／保留次數確認。不改這一組的 RPE（體感優先）。 */
  topCheck?: {
    speed: SpeedKey;
    rir: RirKey;
    consistent: boolean;
    message: string;
    /** 以下為個人量表版本才有：用哪一項的量表、判斷結果、選填實測速度（m/s）。 */
    lift?: MainLift;
    verdict?: RpeVerdict;
    velocityMs?: number | null;
    checkedAt?: string;
  };
  /** 頂組影片。沒有上傳就是沒有這個欄位。 */
  video?: {
    pathname: string;
    url: string;
    contentType: string;
    bytes: number;
    uploadedAt: string;
    stored: "blob" | "local";
    reviewedAt: string | null;
    /** 教練與這位學生的留言。reviewedAt 不是留言。 */
    comments?: VideoComment[];
  };
}

export interface ReadinessEntry {
  id: string;
  studentId: string;
  date: string;
  /** 睡眠 HRV（ms） */
  hrvMs: number;
  /** 靜態心跳（bpm） */
  restingHrBpm: number;
  bodyweightKg: number;
  /** 睡眠時間（小時，可小數） */
  sleepHours: number;
  waistCm: number;
  /** 握力（kg，左右平均或單手） */
  gripKg: number;
  /** 步數（健康紀錄手動輸入；日後由 HealthKit／Health Connect 同步） */
  steps?: number;
  note: string;
}

export interface AdjustmentDecision {
  id: string;
  key: string;
  studentId: string;
  prescriptionId: string;
  status: AdjustmentStatus;
  coachNotifiedAt: string | null;
  updatedAt: string;
}

export interface CoachNotification {
  id: string;
  coachId: string;
  studentId: string;
  studentName: string;
  prescriptionId: string;
  exercise: string;
  ruleId: RuleId;
  explanation: string;
  createdAt: string;
  readAt: string | null;
  channel: "in_app";
}

export type MainLift = "squat" | "bench" | "deadlift";

/** 初始成績（測試或比賽），手動開立，不由紀錄推算。 */
export interface LiftBaseline {
  id: string;
  studentId: string;
  lift: MainLift;
  kg: number;
  date: string;
  source: string;
}

export interface Database {
  users: User[];
  students: Student[];
  coaches: Coach[];
  days: TrainingDay[];
  prescriptions: Prescription[];
  setLogs: SetLog[];
  readiness: ReadinessEntry[];
  decisions: AdjustmentDecision[];
  notifications: CoachNotification[];
  /** 舊資料檔可能沒有此欄位。 */
  baselines?: LiftBaseline[];
  /** 比賽行事曆（舊資料檔可能沒有）。 */
  competitions?: Competition[];
  /** 允許註冊的學生 Email（舊資料檔可能沒有）。 */
  allowedEmails?: string[];
  /** 手寫學習文章。舊資料沒有。 */
  articles?: Article[];
  /** 教練手寫的本週重點。空字串就不顯示。 */
  weeklyFocus?: string;
  /** 學生與教練的問題討論。舊資料檔沒有。 */
  discussions?: DiscussionMessage[];
  /** 教練替學員設定的訓練週期。舊資料檔沒有。 */
  cycles?: TrainingCycle[];
}

/** 訓練週期：從某一週的週一開始，連續幾週。排課時用來算「第幾週」與時期。 */
export interface TrainingCycle {
  id: string;
  studentId: string;
  name: string;
  phase: Phase;
  /** 第 1 週的週一（YYYY-MM-DD） */
  startWeek: string;
  /** 週期長度（週） */
  weeks: number;
  createdAt: string;
  updatedAt: string;
}

/** 問題討論的一則訊息。每位學員一條討論串，可選擇掛在某一堂或某個動作上。 */
export interface DiscussionMessage {
  id: string;
  studentId: string;
  authorRole: Role;
  authorName: string;
  text: string;
  /** 關聯的某一堂（選填） */
  dayId?: string | null;
  /** 關聯的動作名稱（選填） */
  exercise?: string | null;
  createdAt: string;
  /** 對方看過的時間。學生訊息由教練讀取、教練訊息由學生讀取。 */
  readAt: string | null;
}

export type ArticleKind = "coach_view" | "plan" | "athlete" | "podcast";

export interface Article {
  id: string;
  kind: ArticleKind;
  title: string;
  summaryZh: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string | null;
  pick: boolean;
  status: "draft" | "published";
}

export interface Competition {
  id: string;
  studentId: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  time?: string;
  location?: string;
  notes?: string;
  /** 比賽前幾天提醒，預設 [7,1,0]（0 = 當天）。 */
  remindDaysBefore: number[];
  /** 已確認（看過）的提醒天數，例如 [7] 表示 T-7 已讀。 */
  acknowledged?: number[];
  createdAt: string;
  updatedAt?: string;
}
