import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { storageMode } from "@/lib/db";
import { oauthClientConfigured } from "@/lib/google-drive";

export async function GET() {
  const gate = await requireRole("coach");
  if (gate.error) return gate.error;
  return NextResponse.json({ mode: storageMode(), oauthClient: oauthClientConfigured() });
}
