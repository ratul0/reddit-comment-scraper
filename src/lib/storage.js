/*
 * chrome.storage.local wrappers, consumed by popup.js as an ES module
 * (<script type="module">). Handles export settings + scrape history.
 */

const SETTINGS_KEY = "exportSettings";
const HISTORY_KEY = "history";
const HISTORY_CAP = 30;

export const DEFAULT_SETTINGS = {
  scores: true,
  threads: true,
  links: true,
  metadata: true,
  title: true,
  body: true,
  url: true,
  subreddit: true,
};

function area() {
  return chrome.storage.local;
}

export async function getSettings() {
  const out = await area().get(SETTINGS_KEY);
  const stored = out && out[SETTINGS_KEY];
  return Object.assign({}, DEFAULT_SETTINGS, stored || {});
}

export async function setSettings(obj) {
  const merged = Object.assign({}, DEFAULT_SETTINGS, obj || {});
  await area().set({ [SETTINGS_KEY]: merged });
  return merged;
}

export async function getHistory() {
  const out = await area().get(HISTORY_KEY);
  const list = out && out[HISTORY_KEY];
  return Array.isArray(list) ? list : [];
}

export async function addToHistory(dataset) {
  if (!dataset || !dataset.meta) return getHistory();
  const id = dataset.meta.id;
  const entry = {
    key: id || `scrape_${Date.now()}`,
    savedAt: new Date().toISOString(),
    meta: dataset.meta,
    comments: dataset.comments || [],
    unloaded: dataset.unloaded || 0,
    scrapedAt: dataset.scrapedAt || null,
  };

  const list = await getHistory();
  // De-dupe by meta.id (replace existing); newest first.
  const filtered = list.filter((e) => e.meta && e.meta.id !== id);
  filtered.unshift(entry);
  const capped = filtered.slice(0, HISTORY_CAP);
  await area().set({ [HISTORY_KEY]: capped });
  return capped;
}

export async function removeFromHistory(key) {
  const list = await getHistory();
  const next = list.filter((e) => e.key !== key);
  await area().set({ [HISTORY_KEY]: next });
  return next;
}

export async function clearHistory() {
  await area().set({ [HISTORY_KEY]: [] });
  return [];
}
