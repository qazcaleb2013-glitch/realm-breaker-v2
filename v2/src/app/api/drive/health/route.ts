import { NextResponse } from "next/server";
import { driveAuthBroken } from "@/lib/google-drive";

/** 不需登入：雲端硬碟授權是不是壞了。登入頁用它把「發生錯誤」換成看得懂的說明。 */
export async function GET() {
  return NextResponse.json({ broken: await driveAuthBroken() }, { headers: { "cache-control": "no-store" } });
}
