import { readSessionUser } from "@/lib/auth";
import { focusSentences, visibleToStudent } from "@/lib/articles";
import { viewDb } from "@/lib/store";

/** 學生只看已發布。教練看全部，用來核對草稿。 */
export async function GET() {
  const user = await readSessionUser();
  if (!user) return Response.json({ error: "未登入" }, { status: 401 });
  const payload = await viewDb((db) => {
    const articles = db.articles ?? [];
    return {
      weeklyFocus: focusSentences(db.weeklyFocus).join(""),
      articles: user.role === "coach" ? articles : visibleToStudent(articles),
    };
  });
  return Response.json(payload);
}
