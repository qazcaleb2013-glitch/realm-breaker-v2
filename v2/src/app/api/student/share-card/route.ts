import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { readDb } from "@/lib/db";
import { fail } from "@/lib/http";
import { buildShareCardData } from "@/lib/share-card";

/** 取得單一訓練日的打卡分享圖數據（純唯讀，重用既有總量、時長、e1RM 與 PR 演算法）。 */
export async function GET(req: Request) {
  const gate = await requireRole("student");
  if (gate.error) return gate.error;
  const dayId = new URL(req.url).searchParams.get("dayId") ?? "";
  if (!dayId) return fail("缺少訓練日編號", 400);
  const card = await readDb((db) => buildShareCardData(db, gate.user.profileId, dayId));
  return card ? NextResponse.json({ card }) : fail("找不到這一天", 404);
}
