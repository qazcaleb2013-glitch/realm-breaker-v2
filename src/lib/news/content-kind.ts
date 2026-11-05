const COACH_TAGS = ["methodology", "coaching", "coach_view", "rts", "programming"];
export function contentKindOf(item: { content_kind?: string; tags?: string[] }): "news" | "coach_view" {
  if (item.content_kind === "news" || item.content_kind === "coach_view") return item.content_kind;
  return (item.tags ?? []).some((t) => COACH_TAGS.includes(t.toLowerCase())) ? "coach_view" : "news";
}
