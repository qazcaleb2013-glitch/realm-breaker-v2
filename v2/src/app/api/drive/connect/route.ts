import { NextResponse } from "next/server";
import { requireRole, signValue } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { DRIVE_SCOPE, driveAuthBroken, oauthClientConfigured } from "@/lib/google-drive";

/** 教練按「連接雲端硬碟」：導到 Google 同意畫面。 */
export async function GET(req: Request) {
  // 授權碼壞掉時資料庫讀不到、沒辦法登入，所以這時允許不登入就重新授權（只會顯示授權者自己的授權碼，不會改任何資料）
  let uid = "";
  const broken = await driveAuthBroken();
  if (broken) uid = "boot";
  else {
    const gate = await requireRole("coach");
    if (gate.error) return gate.error;
    uid = gate.user.id;
  }
  if (!oauthClientConfigured()) {
    return NextResponse.json({ error: "還沒設定 GOOGLE_CLIENT_ID 與 GOOGLE_CLIENT_SECRET" }, { status: 400 });
  }
  const state = signValue(`${uid}|${Date.now()}`);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: `${appOrigin(req)}/api/drive/callback`,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return NextResponse.redirect(url.toString());
}
