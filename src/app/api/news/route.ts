import { readSessionUser } from "@/lib/auth";
import { readLatestNews } from "@/lib/news/feed";

export async function GET() {
  const user = await readSessionUser();
  if (!user) return Response.json({ error: "請先登入" }, { status: 401 });
  const feed = await readLatestNews();
  return Response.json({ feed }, { headers: { "Cache-Control": "private, no-store" } });
}
