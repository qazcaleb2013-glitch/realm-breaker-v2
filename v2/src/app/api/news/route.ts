import { readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";

interface Item {
  id: string; title: string; title_zh?: string; summary: string; body_zh?: string;
  content_kind?: string; tested_status?: string; source_url?: string; source_name?: string;
  source_date?: string; tags?: string[];
}

export async function GET() {
  if (!(await currentUser())) return NextResponse.json({ error: "請先登入" }, { status: 401 });
  const raw = JSON.parse(readFileSync(path.join(process.cwd(), "data", "news.json"), "utf8")) as { items: Item[] };
  const items = raw.items.map((i) => ({
    id: i.id, title: i.title_zh || i.title, summary: i.summary, body: i.body_zh ?? "",
    kind: i.content_kind ?? "news", tested: i.tested_status ?? "unknown",
    sourceUrl: i.source_url ?? "", sourceName: i.source_name ?? "", date: i.source_date ?? "",
  }));
  return NextResponse.json({ items });
}
