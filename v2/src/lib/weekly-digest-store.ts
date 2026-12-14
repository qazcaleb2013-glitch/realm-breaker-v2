import { readDb, storageMode } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { writePrivateText } from "@/lib/google-drive";
import { DIGEST_FILES, DIGEST_FOLDER, buildWeeklyDigest, digestMarkdown, type WeeklyDigest } from "@/lib/weekly-digest";

/**
 * 算出本週統整並存到雲端硬碟「我的雲端硬碟／Realm Breaker 每週統整」（不分享，只有擁有者看得到）：
 * weekly-digest-latest.md、weekly-digest-latest.json，以及每週一份 weekly-digest-<週一日期>.md。
 * 沒有連雲端硬碟（本機開發）時只回傳結果，不存檔。
 */
export async function saveWeeklyDigest(today = todayTaipei()): Promise<{ digest: WeeklyDigest; saved: string[] }> {
  const digest = await readDb((db) => buildWeeklyDigest(db, today));
  if (storageMode() !== "drive") return { digest, saved: [] };
  const text = digestMarkdown(digest);
  const files = [DIGEST_FILES.weekMd(digest.week), DIGEST_FILES.latestMd, DIGEST_FILES.latestJson];
  await writePrivateText(DIGEST_FOLDER, files[0], text, "text/markdown");
  await writePrivateText(DIGEST_FOLDER, files[1], text, "text/markdown");
  await writePrivateText(DIGEST_FOLDER, files[2], JSON.stringify(digest, null, 1), "application/json");
  return { digest, saved: files };
}
