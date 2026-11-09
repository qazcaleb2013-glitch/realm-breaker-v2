/**
 * 只給空的本機資料庫與單元測試。登入畫面不會讀這份清單，也不要寫進正式 Blob。
 * 正式教練帳號已在 Blob，密碼不在這個檔案。
 */
export const DEV_SEED_ACCOUNTS = [
  {
    role: "student" as const,
    name: "學生一",
    email: "student@demo.local",
    password: "student123",
  },
  {
    role: "student" as const,
    name: "學生二",
    email: "guanlin@demo.local",
    password: "guanlin123",
  },
  {
    role: "coach" as const,
    name: "King",
    email: (process.env.SEED_COACH_EMAIL ?? "king@localhost").trim().toLowerCase() || "king@localhost",
    /** 只給空的本機庫。不是正式環境的密碼。 */
    password: process.env.SEED_COACH_PASSWORD?.trim() || "local-seed-only",
  },
];
