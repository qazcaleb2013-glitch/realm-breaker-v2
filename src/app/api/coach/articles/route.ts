import { requireCoach } from "@/lib/auth";
import { focusSentences, readArticle, upsertArticle } from "@/lib/articles";
import { fail, messageOf, readJson } from "@/lib/request";
import { updateDb } from "@/lib/store";

export async function POST(request: Request) {
  const gate = await requireCoach();
  if (gate.error) return gate.error;
  const body = await readJson(request);
  if (!body) return fail("格式不正確");
  try {
    const saved = await updateDb((db) => {
      const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : crypto.randomUUID();
      const existing = (db.articles ?? []).find((item) => item.id === id);
      const article = readArticle(body, id);
      if (existing?.status === "published" && article.status === "published") article.publishedAt = existing.publishedAt;
      if (body.action === "publish") {
        article.status = "published";
        article.publishedAt = new Date().toISOString();
      }
      if (typeof body.weeklyFocus === "string") db.weeklyFocus = focusSentences(body.weeklyFocus).join("").slice(0, 400);
      upsertArticle(db, article);
      return { articles: db.articles ?? [], weeklyFocus: focusSentences(db.weeklyFocus).join("") };
    });
    return Response.json(saved);
  } catch (error) {
    return fail(messageOf(error));
  }
}
