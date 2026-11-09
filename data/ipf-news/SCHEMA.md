# IPF news feed schema (for the IPF news bot)

Each item in `items[]` should set:

- `content_kind`: `"news"` | `"coach_view"` (required going forward)
  - `news` → 「訓練新聞」 tab: competition results, meet prep and training totals, athlete interviews/Q&A, records
  - `coach_view` → 「頂尖教練看法」 tab: commentary, predictions, and methodology from coaches/analysts (e.g. RTS Mike Tuchscherer, Joey Flexx, Evan Hawk)
- If `content_kind` is missing, the UI falls back on `tags`. Any of `methodology`, `coaching`, `coach_view`, `rts`, `programming` → coach_view; anything else → news.
- `tested_status`: `tested` | `enhanced` | `unknown`. `enhanced` requires `tested_note`. Badges show in both tabs.

## Full article (detail page)

- `body_zh` (required going forward): full Traditional Chinese article body, multi-paragraph. Shown when user taps a news card.
- List UI still uses `title` + `summary`; detail uses `body_zh` (fallback: summary + source_url if body_zh missing).
- Prefer translating the full source into Chinese rather than a one-line summary only.
- Coverage target: athletes who qualified for / competed at SBD Sheffield in recent years, plus their coach teams (methodology, interviews, prep notes). Volume: many items per day when available.

## Detail view fields (click-through article page)

Each card on the list links to `/student/news/[id]` (or `/coach/news/[id]`), so `id` must be unique and URL-safe within `latest.json`.

- `body_zh`: **required going forward** — the full article in Traditional Chinese (繁體中文). Separate paragraphs with a blank line (`\n\n`). Plain text only (no HTML/Markdown). The list view only shows a truncated `summary`; the detail page renders `body_zh`.
  - If `body_zh` is missing, the detail page falls back to `summary` plus a link to `source_url` (old items still work, but please backfill).
- `title_zh`: optional. Only set it when `title` is not already Traditional Chinese; the UI prefers `title_zh` over `title`.
- `summary`: keep it short (1–3 sentences); it is clamped to 3 lines on the list.
- All existing fields (`tested_status`, `tested_note`, `content_kind`, `athletes`, etc.) are unchanged and still shown on the detail page.

## Publishing without a deploy

The app reads Blob pathname `ipf-news/latest.json` (`access: private`, same `BLOB_READ_WRITE_TOKEN` store as `db/db.json`). If the token is missing, the blob is absent, or the payload cannot be parsed, it falls back to the bundled `data/ipf-news/latest.json`.

Upload a daily file (this JSON shape) with:

```bash
node scripts/upload-news.mjs path/to/YYYY-MM-DD.json
```

The script validates the file, merges items into the existing Blob `ipf-news/latest.json`, and also writes `ipf-news/YYYY-MM-DD.json` for `date`. Older items stay unless their `id` or `source_url` appears in the upload (the uploaded copy wins). Two items in the same upload may share a `source_url` when their ids differ; archived items with that URL are removed. Items are ordered newest `source_date` first (id prefix `YYYY-MM-DD` if `source_date` is absent). Both objects are private and may be overwritten. The site picks up the new `latest.json` within about 5 minutes; no commit or redeploy.
