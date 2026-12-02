import { NextResponse } from "next/server";
import { requireRole, signValue } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { DRIVE_SCOPE, oauthClientConfigured } from "@/lib/google-drive";

/** 教練按「連接雲端硬碟」：導到 Google 同意畫面。 */
export async function GET(req: Request) {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  if (!oauthClientConfigured()) {
    return NextResponse.json({ error: "還沒設定 GOOGLE_CLIENT_ID 與 GOOGLE_CLIENT_SECRET" }, { status: 400 });
  }
  const state = signValue(`${gate.user.id}|${Date.now()}`);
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
