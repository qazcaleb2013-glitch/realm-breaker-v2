"use client";

import { Leaderboard } from "@/components/leaderboard";
import { LEADERBOARD_ENABLED } from "@/lib/features";

export default function LeaderboardPage() {
  if (!LEADERBOARD_ENABLED) return <p className="py-10 text-center text-muted">排行榜目前關閉中。</p>;
  return <div className="space-y-4 pb-6"><Leaderboard coach /></div>;
}
