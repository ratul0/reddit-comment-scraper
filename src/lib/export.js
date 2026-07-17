/*
 * Export helpers, consumed by popup.js as an ES module
 * (<script type="module">).
 */

// Full set of CSV columns (post_url is the new post-permalink column).
const COLUMNS = [
  "post_title",
  "subreddit",
  "post_url",
  "post_author",
  "post_score",
  "num_comments",
  "id",
  "parent_id",
  "depth",
  "author",
  "body",
  "score",
  "created_utc",
  "permalink",
  "is_submitter",
];

/*
 * Maps each "Include in export" toggle to the columns / object keys it controls.
 * Used to filter both CSV columns and JSON keys.
 */
export const FIELD_GROUPS = {
  title: ["post_title"],
  subreddit: ["subreddit"],
  url: ["post_url"],
  scores: ["post_score", "score"],
  body: ["body"],
  threads: ["id", "parent_id", "depth"],
  links: ["permalink"],
  metadata: [
    "post_author",
    "num_comments",
    "author",
    "created_utc",
    "is_submitter",
  ],
};

// Reverse lookup: column/key -> toggle group.
const FIELD_TO_GROUP = (() => {
  const map = {};
  for (const group of Object.keys(FIELD_GROUPS)) {
    for (const field of FIELD_GROUPS[group]) map[field] = group;
  }
  return map;
})();

// Object keys present on the post (meta) and each comment, for JSON filtering.
const META_KEYS = [
  "id",
  "title",
  "subreddit",
  "author",
  "url",
  "score",
  "num_comments",
];
const COMMENT_KEYS = [
  "id",
  "parent_id",
  "depth",
  "author",
  "body",
  "score",
  "created_utc",
  "permalink",
  "is_submitter",
];

// Maps actual post-object keys to the column name that carries their toggle.
const META_KEY_TO_FIELD = {
  title: "post_title",
  subreddit: "subreddit",
  url: "post_url",
  author: "post_author",
  score: "post_score",
  num_comments: "num_comments",
  // id has no toggle; always kept (identifier).
};

function fieldEnabled(field, settings) {
  if (!settings) return true; // back-compat: undefined settings = everything
  const group = FIELD_TO_GROUP[field];
  if (!group) return true; // fields without a group are always included
  return settings[group] !== false;
}

// Returns the active subset of COLUMNS for the given settings object.
export function activeColumns(settings) {
  if (!settings) return COLUMNS.slice();
  return COLUMNS.filter((col) => fieldEnabled(col, settings));
}

function columnValue(col, meta, c) {
  switch (col) {
    case "post_title":
      return meta.title;
    case "subreddit":
      return meta.subreddit;
    case "post_url":
      return meta.url;
    case "post_author":
      return meta.author;
    case "post_score":
      return meta.score;
    case "num_comments":
      return meta.num_comments;
    case "id":
      return c.id;
    case "parent_id":
      return c.parent_id;
    case "depth":
      return c.depth;
    case "author":
      return c.author;
    case "body":
      return c.body;
    case "score":
      return c.score;
    case "created_utc":
      return c.created_utc;
    case "permalink":
      return c.permalink;
    case "is_submitter":
      return c.is_submitter;
    default:
      return "";
  }
}

function escapeCSV(value) {
  if (value == null) value = "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function toCSV(meta, comments, settings) {
  const cols = activeColumns(settings);
  const rows = [cols.join(",")];
  for (const c of comments) {
    const row = cols.map((col) => escapeCSV(columnValue(col, meta, c)));
    rows.push(row.join(","));
  }
  return rows.join("\r\n");
}

function filterMeta(meta, settings) {
  if (!settings) return meta;
  const out = {};
  for (const key of META_KEYS) {
    if (!(key in meta)) continue;
    const field = META_KEY_TO_FIELD[key];
    if (!field || fieldEnabled(field, settings)) out[key] = meta[key];
  }
  return out;
}

function filterComment(c, settings) {
  if (!settings) return c;
  const out = {};
  for (const key of COMMENT_KEYS) {
    if (!(key in c)) continue;
    if (fieldEnabled(key, settings)) out[key] = c[key];
  }
  return out;
}

export function filterForExport(meta, comments, settings) {
  return {
    post: filterMeta(meta, settings),
    comments: settings
      ? comments.map((c) => filterComment(c, settings))
      : comments,
  };
}

export function toJSON(meta, comments, extra, settings) {
  const filtered = filterForExport(meta, comments, settings);
  return JSON.stringify(
    Object.assign(filtered, extra || {}),
    null,
    2
  );
}

export function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for environments without the async clipboard API.
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

export function safeFilename(meta, ext) {
  const sub = (meta.subreddit || "reddit").replace(/[^a-z0-9_-]/gi, "");
  const id = (meta.id || "post").replace(/[^a-z0-9_-]/gi, "");
  return `reddit_${sub}_${id}.${ext}`;
}
