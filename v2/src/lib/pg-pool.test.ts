import { describe, expect, it } from "vitest";
import { poolConfig, postgresConfigured } from "@/lib/pg-pool";

const env = (v: Record<string, string>) => v as unknown as NodeJS.ProcessEnv;

describe("資料庫連線設定", () => {
  it("遠端一律加密；網址裡的 sslmode 拿掉，有憑證就驗證", () => {
    const url = "postgresql://postgres.ref:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=x";
    const plain = poolConfig(env({ DATABASE_URL: url }));
    expect(plain.ssl).toEqual({ rejectUnauthorized: false });
    expect(plain.connectionString).not.toContain("sslmode");
    expect(poolConfig(env({ POSTGRES_URL: url, DB_CA_CERT: "A\\nB" })).ssl).toEqual({ ca: "A\nB" });
    expect(poolConfig(env({ DATABASE_URL: "postgres://a@127.0.0.1:5432/x" })).ssl).toBe(false);
  });

  it("沒設定、或格式錯時不把密碼帶進錯誤訊息", () => {
    expect(postgresConfigured(env({}))).toBe(false);
    expect(() => poolConfig(env({ DATABASE_URL: "not a url secretpw" }))).toThrow(/格式不對/);
    expect(() => poolConfig(env({ DATABASE_URL: "not a url secretpw" }))).not.toThrow(/secretpw/);
  });
});
