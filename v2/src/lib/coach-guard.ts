import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";

/** 教練頁面的伺服器端權限檢查：沒登入或不是教練就導回首頁。每個教練 page 都要呼叫（layout 不夠）。 */
export async function requireCoachPage() {
  const user = await currentUser();
  if (!user || user.role !== "coach") redirect("/");
  return user;
}
