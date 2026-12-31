import type { AdjustmentDraft, VolumeMode } from "@/lib/rules";

export type Role = "student" | "coach";

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: Role;
  /** student 帳號指向 students.id；coach 帳號指向 coaches.id */
  profileId: string;
  /** 學員密碼的加密備份（AES-GCM），只有教練端能看；沒有就是還沒記錄過。 */
  passwordEnc?: string;
}

export interface Coach {
  id: string;
  name: string;
}

export interface CustomExerciseEntry {
  id?: string;
  coachId: string;
  name: string;
  en?: string;
  aliases?: string[];
  equipmentGroup?: import("@/lib/exercise-catalog").EquipmentGroupKey;
  equipment?: string;
  patterns?: import("@/lib/exercise-catalog").CatalogPatternKey[];
  role?: "main" | "accessory";
  lastUsedAt: string;
  count: number;
}

export interface Student {
  id: string;
  coachId: string;
  name: string;
  active: boolean;
  /** 教練留給學員的提醒，顯示在課表最上方 */
  coachNote: string;
  /** 教練設定的目標體重（kg），選填 */
  targetWeightKg?: number | null;
  /** 這位學員自己的換算比例（動作庫 id → 比例），只由教練設定；沒設的動作用動作庫預設。 */
  ratioOverrides?: Record<string, number>;
  /** DOTS 用的性別（教練設定）；沒設當男生算 */
  sex?: "M" | "F";
  /** 基本資料（恢復力評估用）：學員自己填，教練也能改 */
  profile?: StudentProfile;
  /** 恢復力四元素評估（教練端） */
  recoveryAssessment?: RecoveryAssessment;
  /** 教練替這位學員調整的 RPE 表起點：RPE 10 做 5 下 = 1RM 的幾 %（0–1）；沒設用三項各自的預設 */
  rpePriors?: Partial<Record<"squat" | "bench" | "deadlift", number>>;
  /** 這位學員的個人 RPE 表（次數 × RPE → %1RM），教練存的；沒存的項目用起點曲線算出的預設表。教練端和學員端用同一張。 */
  rpeTables?: Partial<Record<"squat" | "bench" | "deadlift", StoredRpeTable>>;
  /** 這位學員的重量級距（kg）：建議重量、區間都取到這個級距的整數倍；default 是沒另外設的動作用的 */
  loadSteps?: Partial<Record<"default" | "squat" | "bench" | "deadlift", number>>;
}

export interface StoredRpeTable {
  /** [次數 1..10][RPE 6, 6.5 … 10] → %1RM（0–1） */
  grid: number[][];
  updatedAt: string;
}

export interface StudentProfile {
  /** 生日 YYYY-MM-DD */
  birthDate: string | null;
  heightCm: number | null;
  /** 基準體重；有近 30 天的每日體重紀錄時以紀錄為準 */
  bodyweightKg: number | null;
  /** 開始規律重量訓練的年份（選填） */
  trainingSinceYear: number | null;
  updatedAt: string;
}

/** 訓練週期：從某個週一開始，持續 weeks 週。 */
export interface Cycle {
  id: string;
  studentId: string;
  name: string;
  /** 週一，YYYY-MM-DD */
  startWeek: string;
  weeks: number;
  /** 每週推進規則。沒有就用預設值。 */
  progression?: import("@/lib/progression").Progression;
}

/** 訓練影片。實際檔案在雲端硬碟（或本機開發時的 data/media）。 */
export interface VideoReview {
  verdict: "good" | "fix";
  /** 有問題的地方（從常見問題挑，或教練自己打） */
  issues: string[];
  comment: string;
  coachName: string;
  at: string;
  /** 學員按「知道了」的時間 */
  seenAt: string | null;
}

export interface Video {
  id: string;
  studentId: string;
  /** 對應的動作（可選）；用來找「上一次訓練影片」 */
  prescriptionId: string | null;
  exercise: string;
  date: string;
  mime: string;
  size: number;
  note: string;
  uploadedBy: Role;
  createdAt: string;
  status: "uploading" | "ready";
  /** 雲端硬碟檔案 ID；本機開發時為 null */
  driveFileId: string | null;
  /** 已設為「知道連結的任何人可檢視」（教練端 Drive 嵌入播放需要）；舊影片沒有此欄位，教練第一次開啟時補設 */
  driveShared?: boolean;
  /** 影片測槓速的結果（教練或學員在瀏覽器分析後存的） */
  /** 這支是 Top set 影片（會用來測槓速）；沒有這個欄位的舊影片視為是 */
  topSet?: boolean;
  /** 這支影片拍的是第幾組（SetLog.setNo）；舊影片沒有，只知道是哪個動作 */
  setNo?: number | null;
  /** 教練看完影片給的回饋；學員今天頁會跳提醒，看過後記 seenAt */
  review?: VideoReview | null;
  vbt?: { reps: { mcv: number; peak: number; romM: number; startT?: number; endT?: number }[]; lossPct: number | null; best: number | null; plateCm: number; analyzedAt: string } | null;
}

/** 一天的課。date 是 YYYY-MM-DD（台北時間日曆日）。 */
export interface Day {
  id: string;
  studentId: string;
  date: string;
  title: string;
  weekNo: number;
  /** 技術／D2 日：主項 RPE ≥ 8 時，進階上限 2.5% */
  isD2: boolean;
  /** 學員自己寫的今天訓練筆記 */
  studentNote?: string;
  /** 學員按「完成這天」的時間（沒按也會因為組數做完而自動算完成） */
  completedAt?: string | null;
  /** 學員按「這天沒練」 */
  skipped?: boolean;
  /** 練完後學員點的感覺 1–5（😫…🔥），給教練看 */
  feeling?: number | null;
  /** 整堂課的感覺（session RPE 4 至 10，級距 0.5；歷史舊資料可能含小於 4 的數值）與時長（分鐘）；相乘 = 當天訓練負荷 */
  sessionRpe?: number | null;
  sessionMinutes?: number | null;
}

/** 強度指標：RPE、RIR（還能做幾下）、MRS（做到技術力竭）。主項一律用 RPE。 */
export type Effort = "rpe" | "rir" | "mrs";

export interface Prescription {
  id: string;
  dayId: string;
  studentId: string;
  order: number;
  exercise: string;
  isMain: boolean;
  sets: number;
  reps: number;
  targetRpe: number;
  /** 沒有就是 "rpe"（舊資料） */
  effort?: Effort;
  /** effort 是 rir 時的目標（還能做幾下） */
  targetRir?: number;
  loadMinKg: number;
  loadMaxKg: number;
  plannedKg: number;
  volumeMode: VolumeMode;
  maxExtraSets: number;
  note: string;
  /** 沒有或 "straight" = 直排（每組一樣）。"topset" = 第 1 組 Top set，其餘為回拉組（只主項）。 */
  scheme?: PrescriptionScheme;
  /** topset 才有：Top set 的次數 */
  topSetReps?: number;
  /** topset 才有：回拉組重量 = Top set 實際重量 × 這個百分比 */
  backoffPct?: number;
  /** topset 才有：回拉組的目標 RPE（沒設就用 targetRpe） */
  backoffRpe?: number;
  /** 熱身說明（教練寫給學員看，例如「槓鈴 ×10、40kg ×5、60kg ×3」） */
  warmup?: string;
}
export type PrescriptionScheme = "straight" | "topset";

export interface SetLog {
  id: string;
  prescriptionId: string;
  studentId: string;
  setNo: number;
  isWorking: boolean;
  loadKg: number;
  reps: number;
  /** effort 是 rir 時 = 10 − RIR；mrs 時 = 到達技術力竭 ? 10 : 0 */
  rpe: number;
  /** 輔助項用 RIR 記錄時才有 */
  rir?: number | null;
  /** 測試組：只有勾了才會計入最佳紀錄（PR／RM）。 */
  isTest?: boolean;
  /** RPE 是學員自己點的（picked），還是沿用預設（default：同上一組、回拉組照課表、沒動過的預設值）。舊資料沒有這個欄位。 */
  rpeSource?: "picked" | "default";
  /** 學員沒有器材時改做的替代動作名稱；有值就不計入原動作的走勢與 PR。 */
  substitute?: string;
  /** 手機端產生的唯一碼；離線補送時用來避免同一組重複記錄。 */
  clientId?: string;
  /** 輔助項用 MRS 記錄時才有：有沒有做到技術力竭 */
  mrs?: boolean | null;
  /** 教練修改過這組的最後時間（C5 教練修改註記，持久化在紀錄上）。 */
  coachModifiedAt?: string;
  note: string;
  at: string;
}

export type AdjustmentStatus = "open" | "accepted" | "rejected";

export interface Adjustment {
  id: string;
  studentId: string;
  dayId: string;
  prescriptionId: string;
  draft: AdjustmentDraft;
  status: AdjustmentStatus;
  createdAt: string;
  /** 教練看過並回覆的文字 */
  coachReply: string;
}

/**
 * 每日狀態。客觀數據為主，主觀分數為補充。全部選填，只做紀錄，不自動改重量。
 * 各欄位單位：睡眠 小時、HRV 毫秒（RMSSD）、靜態心跳 bpm、握力 kg（慣用手）、體重 kg。
 */
export interface Readiness {
  id: string;
  studentId: string;
  date: string;
  sleepHours: number | null;
  hrv: number | null;
  restingHr: number | null;
  gripKg: number | null;
  /** 當天步數（之後可由手機健康／手環自動帶入） */
  steps: number | null;
  bodyweightKg: number | null;
  /** 腰圍（cm）、當天蛋白質／碳水攝取（g）；體重控制用，舊資料沒有這幾欄 */
  waistCm?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  /** 主觀 1–5，越高越累／越痠／越有壓力（痠痛、壓力）或越好（心情） */
  soreness: number | null;
  stress: number | null;
  mood: number | null;
  /** 晨檢整體體感 1 至 5，越高越好（練前填寫，與練後 Day.feeling 不同）；舊資料無此欄 */
  bodyFeel?: number | null;
}

export interface Thread {
  id: string;
  studentId: string;
  authorRole: Role;
  authorName: string;
  text: string;
  at: string;
}

export interface Database {
  users: User[];
  coaches: Coach[];
  students: Student[];
  days: Day[];
  prescriptions: Prescription[];
  sets: SetLog[];
  adjustments: Adjustment[];
  readiness: Readiness[];
  threads: Thread[];
  cycles: Cycle[];
  videos: Video[];
  /** 學員（或教練）手動填的 PR / 1～10RM。同一動作同一次數只留一筆，會覆蓋自動統計。 */
  repRecords?: RepRecord[];
  /** 動作庫（沒設定就用預設）。 */
  exerciseLibrary?: import("@/lib/exercise-library").ExerciseDef[];
  /** 教練在排課中輸入過的自訂動作名稱（不在內建動作庫內者），依最近使用排序提供自動完成。 */
  customExercises?: CustomExerciseEntry[];
  /** 學員自己設的替代動作（每個課表動作最多一筆）。 */
  substitutions?: Substitution[];
  /** 比賽日期（學員自己輸入，教練也能改）。 */
  competitions?: Competition[];
  /** 教練在待辦清單按「處理完」的項目（key） */
  /** 訓練中新紀錄（慶祝＋教練收件匣） */
  prs?: import("@/lib/pr").PrEvent[];
  /** 排行榜是否開放給學員看 */
  leaderboardPublic?: boolean;
  /** 排行榜計分：dots（預設）或 IPF GL */
  leaderboardFormula?: "dots" | "gl";
  inboxDone?: { coachId: string; key: string; at: string }[];
  /** 學員回報的身體不適（疼痛部位與程度） */
  pains?: PainReport[];
  /** 推播通知：VAPID 金鑰（私鑰加密保存）、各帳號的訂閱、休息倒數的排程代號 */
  push?: PushState;
  /** 學員週報（每位學員每週存一筆，重算時原地覆蓋並遞增版次） */
  studentWeeklyReports?: import("@/lib/student-weekly-report").StudentWeeklyReportRecord[];
  /** Antigravity AI 週評估與週期完成評估（每位學員 × 週次 × 事件存一筆，重送時原地覆蓋） */
  studentWeeklyEvaluations?: StudentWeeklyEvaluationRecord[];
}

export type WeeklyEvaluationEvent = "weekly_report_ready" | "cycle_complete";

export interface StudentWeeklyEvaluationRecord {
  id: string;
  studentId: string;
  week: string;
  event: WeeklyEvaluationEvent;
  model: string;
  markdown: string;
  createdAt: string;
  updatedAt: string;
}

export interface PushSub { userId: string; endpoint: string; keys: { p256dh: string; auth: string }; createdAt: string }
export interface PushState { publicKey: string; privateKeyEnc: string; subs: PushSub[]; rest?: Record<string, string> }

export type PainArea = "neck" | "shoulder" | "elbow" | "wrist" | "upperBack" | "lowerBack" | "hip" | "knee" | "ankle" | "other";
export type PainSide = "L" | "R" | "both";

/** 一筆不適回報：某天、某部位、程度 1–10。同一天同部位同側只留一筆（再送出就覆蓋）。 */
export interface PainReport {
  id: string;
  studentId: string;
  date: string;
  area: PainArea;
  side: PainSide | null;
  /** 1 = 有一點感覺，10 = 非常痛 */
  level: number;
  note: string;
  createdAt: string;
}

export interface CompetitionResult {
  bodyweightKg: number;
  squat: number;
  bench: number;
  deadlift: number;
  reportedBy: Role;
  at: string;
}

/** 一場比賽。 */
export interface Competition {
  id: string;
  studentId: string;
  name: string;
  /** 比賽日期 YYYY-MM-DD（台北時間日曆日） */
  date: string;
  /** 體重級，例如 "83"；選填 */
  weightClass: string;
  note: string;
  createdBy: Role;
  updatedAt: string;
  /** 教練排的試舉（三把，kg）。attemptsPublished 前學員看不到。 */
  attempts?: Partial<Record<"squat" | "bench" | "deadlift", number[]>>;
  attemptsPublished?: boolean;
  /** 比賽目標（各項 kg，選填） */
  goal?: Partial<Record<"squat" | "bench" | "deadlift", number>>;
  /** 賽後成績：每項「成功的最好一把」（kg，0＝沒有成功的）與過磅體重。排行榜只用這個。 */
  result?: CompetitionResult;
  /** 學員回報每把成功與否 */
  results?: Partial<Record<"squat" | "bench" | "deadlift", (boolean | null)[]>>;
}

/** 學員在某個課表動作上設的替代動作（沒器材時用）。 */
export interface Substitution {
  id: string;
  studentId: string;
  prescriptionId: string;
  exercise: string;
  updatedAt: string;
}

/** 手動輸入的最佳紀錄（覆蓋該動作該次數的自動統計值）。 */
export interface RepRecord {
  id: string;
  studentId: string;
  exercise: string;
  /** 1 = PR（1RM），其餘 2～10 */
  reps: number;
  kg: number;
  /** 達成日期 YYYY-MM-DD */
  date: string;
  note: string;
  updatedBy: Role;
  updatedAt: string;
}

/** 恢復力四元素評估（教練填，只給建議、不會自動改課表）。 */
export interface RecoveryAssessment {
  inputs: import("@/lib/recovery-assessment").RecoveryInputs;
  updatedAt: string;
}
