import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { fail } from "@/lib/http";

/** 目前登入者的名字與 Email（設定頁顯示用；Email 只能由教練建立，不能自己改）。 */
export async function GET() {
  const user = await currentUser();
  if (!user) return fail("請先登入", 401);
  return NextResponse.json({ name: user.name, email: user.email, role: user.role });
}
