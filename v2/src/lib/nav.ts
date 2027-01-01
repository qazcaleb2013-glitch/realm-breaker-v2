import { ICONS } from "@/components/rail-icons";

/**
 * 導覽設定（純資料，伺服器與瀏覽器都能用，也方便寫測試確認每個頁面都還有入口）。
 * RB-16 混合方向：
 * - 學員底部漂浮導覽：今天／紀錄／進度（3 頁籤）；身體狀態、學習、我的設定與大字模式在左上抽屜。
 * - 教練底部漂浮導覽：總覽／學員／排課（3 頁籤）；週報、動作庫、簡報、方法論在左上抽屜。
 * - 抽屜依使用頻率分組：學員「訓練／其他」，教練「每天／工具與參考」。
 */
export interface NavEntry {
  href: string;
  label: string;
  en: string;
  icon: string;
  /** 抽屜分組標題 */
  group: string;
  match: (path: string) => boolean;
}

export const STUDENT_GROUPS = { main: "訓練", more: "其他" } as const;
export const COACH_GROUPS = { main: "每天", more: "工具與參考" } as const;

const isToday = (p: string) => p === "/student" || p === "/student/checkin";

/** 學員底部漂浮導覽 3 頁籤（今天／紀錄／進度）。 */
export const STUDENT_TABS: { href: string; label: string; icon: "today" | "history" | "progress"; match: (p: string) => boolean }[] = [
  { href: "/student", label: "今天", icon: "today", match: isToday },
  { href: "/student/history", label: "紀錄", icon: "history", match: (p) => p.startsWith("/student/history") },
  { href: "/student/progress", label: "進度", icon: "progress", match: (p) => p.startsWith("/student/progress") },
];

/** 學員抽屜：所有頁面都在這裡找得到。 */
export const STUDENT_DRAWER: NavEntry[] = [
  { href: "/student", label: "今天", en: "TODAY", icon: ICONS.today, group: STUDENT_GROUPS.main, match: (p) => p === "/student" },
  { href: "/student/checkin?edit=1", label: "身體狀態", en: "STATUS", icon: ICONS.status, group: STUDENT_GROUPS.main, match: (p) => p === "/student/checkin" },
  { href: "/student/history", label: "紀錄", en: "LOG", icon: ICONS.history, group: STUDENT_GROUPS.main, match: (p) => p.startsWith("/student/history") },
  { href: "/student/progress", label: "進度", en: "PROGRESS", icon: ICONS.progress, group: STUDENT_GROUPS.main, match: (p) => p.startsWith("/student/progress") },
  { href: "/student/technique", label: "學習", en: "LEARN", icon: ICONS.learn, group: STUDENT_GROUPS.more, match: (p) => p.startsWith("/student/technique") },
  { href: "/student/settings", label: "我的設定", en: "SETTINGS", icon: ICONS.settings, group: STUDENT_GROUPS.more, match: (p) => p.startsWith("/student/settings") },
];

/** 目前頁面是否只在抽屜裡（不在學員底部 3 頁籤）。 */
export function studentMenuActive(path: string): boolean {
  return !STUDENT_TABS.some((t) => t.match(path)) && STUDENT_DRAWER.some((d) => d.match(path));
}

/** 教練底部漂浮導覽 3 頁籤（總覽／學員／排課）。 */
export const COACH_TABS = [
  { href: "/coach/overview", label: "總覽", icon: ICONS.overview },
  { href: "/coach", label: "學員", icon: ICONS.students },
  { href: "/coach/plan", label: "排課", icon: ICONS.plan },
] as const;

/** 教練抽屜：每天用的（總覽、學員、排課、週報）在上，工具與參考在下。 */
export function coachDrawer({ video = false, leaderboard = false }: { video?: boolean; leaderboard?: boolean } = {}): NavEntry[] {
  const M = COACH_GROUPS.main;
  const T = COACH_GROUPS.more;
  return [
    { href: "/coach/overview", label: "總覽", en: "OVERVIEW", icon: ICONS.overview, group: M, match: (p) => p.startsWith("/coach/overview") },
    { href: "/coach", label: "學員", en: "ATHLETES", icon: ICONS.students, group: M, match: (p) => p === "/coach" },
    { href: "/coach/plan", label: "排課", en: "PLAN", icon: ICONS.plan, group: M, match: (p) => p.startsWith("/coach/plan") },
    { href: "/coach/report", label: "週報", en: "REPORT", icon: ICONS.report, group: M, match: (p) => p.startsWith("/coach/report") },
    { href: "/coach/library", label: "動作庫", en: "LIBRARY", icon: ICONS.library, group: T, match: (p) => p.startsWith("/coach/library") },
    { href: "/coach/brief", label: "簡報", en: "BRIEF", icon: ICONS.brief, group: T, match: (p) => p.startsWith("/coach/brief") },
    ...(video ? [{ href: "/coach/videos", label: "影片", en: "VIDEOS", icon: ICONS.videos, group: T, match: (p: string) => p.startsWith("/coach/videos") }] : []),
    { href: "/coach/methodology", label: "方法論", en: "METHOD", icon: ICONS.methodology, group: T, match: (p) => p.startsWith("/coach/methodology") },
    ...(leaderboard ? [{ href: "/coach/leaderboard", label: "排行", en: "RANKING", icon: ICONS.leaderboard, group: T, match: (p: string) => p.startsWith("/coach/leaderboard") }] : []),
  ];
}
