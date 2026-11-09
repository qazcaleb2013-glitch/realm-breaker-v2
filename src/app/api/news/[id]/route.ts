import { readSessionUser } from "@/lib/auth";
import { findNewsItem } from "@/lib/news/feed";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await readSessionUser();
  if (!user) return Response.json({ error: "請先登入" }, { status: 401 });
  const { id } = await params;
  const found = await findNewsItem(id);
  if (!found) return Response.json({ error: "找不到這則新聞" }, { status: 404 });
  const { feed, item } = found;
  return Response.json(
    { item, feed: { date: feed.date, source_agent: feed.source_agent } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
