/** 底部導覽。月曆不在這裡；比賽資料仍走 /student/calendar。 */
export const STUDENT_NAV = [
  { href: "/student", label: "課表", icon: "M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 4v16M17.5 4v16" },
  { href: "/student/progress", label: "進度", icon: "M4 16l4.5-5 3.5 3.5L20 6" },
  { href: "/student/news", label: "學習", icon: "M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" },
  { href: "/student/settings", label: "我的", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6" },
] as const;

export const COACH_NAV = [
  { href: "/coach", label: "學生", icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  { href: "/coach/plan", label: "課表", icon: "M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 4v16M17.5 4v16" },
  { href: "/coach/videos", label: "影片", icon: "M4 6h12v12H4zM16 10l4-2v8l-4-2" },
  { href: "/coach/settings", label: "設定", icon: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a7.8 7.8 0 0 0 .1-2l2-1.2-2-3.4-2.3.6a8 8 0 0 0-1.7-1L15 5h-4l-.5 2.9a8 8 0 0 0-1.7 1L6.5 8.4l-2 3.4L6.5 13a7.8 7.8 0 0 0 .1 2l-2 1.2 2 3.4 2.3-.6a8 8 0 0 0 1.7 1L11 22h4l.5-2.9a8 8 0 0 0 1.7-1l2.3.6 2-3.4z" },
] as const;

export function isStudentNavActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/student" && pathname.startsWith(`${href}/`));
}

export function isCoachNavActive(pathname: string, href: string): boolean {
  if (href === "/coach") return pathname === "/coach";
  return pathname === href || pathname.startsWith(`${href}/`);
}
