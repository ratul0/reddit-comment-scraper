# Reddit Comment Scraper

A personal Manifest V3 Chrome extension. Open any Reddit post, click **Scrape
Comments**, and it pulls the full comment thread (authors, timestamps, scores,
nesting), shows live progress and a clean threaded view, then exports to
**CSV**, **JSON**, or the **clipboard**.

## How it works

Reddit exposes structured JSON for any post by appending `.json` to the
permalink (e.g. `…/comments/abc/title.json?limit=500&raw_json=1`). The scraper
runs in the page context (injected on demand), so the fetch is **same-origin** —
no CORS, no API keys, no OAuth.

- Element `[0]` of the response = the post (a `t3`), element `[1]` = the comments
  listing (`t1`s).
- It recursively walks `replies`, flattening nested comments and tracking
  `depth`.
- Collapsed threads appear as `more` objects (`kind: "more"`). They are expanded
  via `/api/morechildren`, capped at **50 batches** (configurable as
  `maxBatches` in `src/content.js`). If the cap is hit, the popup shows how many
  comments were not loaded.

### Captured fields

- **Per comment:** `id`, `parent_id`, `depth`, `author`, `body`, `score`,
  `created_utc` (ISO timestamp), `permalink`, `is_submitter`.
- **Per post (once):** `title`, `subreddit`, `author`, `url`, `score`,
  `num_comments`.

Export filenames: `reddit_<subreddit>_<postid>.csv` / `.json`.

## File structure

```
manifest.json          MV3 manifest
src/content.js         injected scraper: fetch + parse + progress
src/popup.html/css/js  popup UI, progress, results, export buttons
src/lib/parse.js       flattenComments(), fetchMore() (injected, non-module)
src/lib/export.js      toCSV(), toJSON(), download(), copyToClipboard() (module)
src/lib/storage.js     scrape history + export settings via chrome.storage.local
icons/                 16 / 48 / 128 px
scripts/gen_icons.js   regenerates the PNG icons
```

## Install (load unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this folder
   (`reddit comment scrapper`).
4. Pin the extension and open any Reddit post.

## Usage

1. Navigate to a Reddit post (any `…/comments/…` page).
2. Click the extension icon — the popup shows the post title and enables the
   **Scrape Comments** button.
3. Click it. Watch the progress bar; results render as an indented thread.
4. Use **CSV**, **JSON**, or **Copy** to export the in-memory dataset.

## How to test

Because this needs a real Chrome with a logged-in Reddit page, test manually
after loading unpacked:

1. **Large thread** — open a post with hundreds/thousands of comments; confirm
   the count chip and that the progress bar advances through fetch → parse →
   expand.
2. **Collapsed `more`** — open a thread with "load more comments" / "continue
   this thread" links; confirm those comments appear after expansion, and that
   if the cap is hit you see the "N collapsed comment(s) were not loaded" notice.
3. **old.reddit.com** — open a post on `old.reddit.com`; scraping should still
   work (host permission is `*://*.reddit.com/*`).
4. **Non-post page** — open `reddit.com` home or a subreddit listing; the
   **Scrape Comments** button must be **disabled** with a hint in the status
   line.
5. **Exports** — after a scrape, click CSV and JSON (files download as
   `reddit_<sub>_<id>.*`) and Copy (button flashes "Copied!"); open the CSV and
   confirm commas/quotes/newlines inside comment bodies are properly escaped.

### Static validation (no browser)

```bash
node --check src/content.js
node --check src/popup.js
node --check src/lib/parse.js
node --check src/lib/export.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'))"
```

## Privacy

All scraping and exporting happens locally in your browser; nothing is sent to
any developer-controlled server. See [PRIVACY.md](PRIVACY.md) for the full
privacy policy.

## Limitations

- `more`/"continue thread" expansion is capped (50 batches) for speed; very
  large threads may leave some deeply collapsed comments unloaded (surfaced in
  the popup).
- The threaded view renders the first 1000 comments for performance; **all**
  comments are always included in exports.
- Reddit only, current post only — no subreddit-wide crawling, storage, or auth.
