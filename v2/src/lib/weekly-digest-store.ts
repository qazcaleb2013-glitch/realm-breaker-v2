import { readDb, storageMode } from "@/lib/db";
import { todayTaipei } from "@/lib/dates";
import { writeText } from "@/lib/google-drive";
import { DIGEST_FILES, buildWeeklyDigest, digestMarkdown, type WeeklyDigest } from "@/lib/weekly-digest";

/**
 * 算出本週統整並存到雲端硬碟（App 自己的資料夾，只有擁有者看得到，不公開）：
 * weekly-digest-latest.md、weekly-digest-latest.json，以及每週一份 weekly-digest-<週一日期>.md。
 * 沒有連雲端硬碟（本機開發）時只回傳結果，不存檔。
 */
export async function saveWeeklyDigest(today = todayTaipei()): Promise<{ digest: WeeklyDigest; saved: string[] }> {
  const digest = await readDb((db) => buildWeeklyDigest(db, today));
  if (storageMode() !== "drive") return { digest, saved: [] };
  const text = digestMarkdown(digest);
  const files = [DIGEST_FILES.weekMd(digest.week), DIGEST_FILES.latestMd, DIGEST_FILES.latestJson];
  await writeText(files[0], text, "text/markdown");
  await writeText(files[1], text, "text/markdown");
  await writeText(files[2], JSON.stringify(digest, null, 1), "application/json");
  return { digest, saved: files };
}
