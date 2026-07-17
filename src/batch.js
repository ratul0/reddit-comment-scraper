import { download, filterForExport } from "./lib/export.js";
import { getSettings } from "./lib/storage.js";

const COMMENTS_RE = /\/comments\/([a-z0-9]+)/i;
const CONCURRENCY = 2;
const MAX_ATTEMPTS = 2;
const SCRAPE_TIMEOUT_MS = 5 * 60 * 1000;

const els = {
  summary: document.getElementById("summary"),
  startBtn: document.getElementById("startBtn"),
  downloadBtn: document.getElementById("downloadBtn"),
  status: document.getElementById("status"),
  counter: document.getElementById("counter"),
  progressFill: document.getElementById("progressFill"),
  duplicateNote: document.getElementById("duplicateNote"),
  threadList: document.getElementById("threadList"),
};

let candidates = [];
let batch = null;
let duplicateTabs = 0;
const rows = new Map();

function redditPostId(url) {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)reddit\.com$/.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(COMMENTS_RE);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function cleanTitle(tab) {
  return (tab.title || "Untitled Reddit post").replace(/\s*:\s*r\/.*$/, "");
}

function setRow(tabId, state, text) {
  const row = rows.get(tabId);
  if (!row) return;
  row.dataset.state = state;
  row.querySelector(".thread__state").textContent = text;
}

function renderCandidates(duplicates) {
  els.threadList.replaceChildren();
  rows.clear();
  candidates.forEach((tab, index) => {
    const row = document.createElement("div");
    row.className = "thread";
    row.dataset.state = "queued";
    row.innerHTML =
      `<span class="thread__index">${index + 1}</span>` +
      `<span class="thread__title"></span>` +
      `<span class="thread__state">Queued</span>`;
    row.querySelector(".thread__title").textContent = cleanTitle(tab);
    rows.set(tab.id, row);
    els.threadList.appendChild(row);
  });
  els.duplicateNote.textContent = duplicates
    ? `${duplicates} duplicate tab${duplicates === 1 ? "" : "s"} skipped`
    : "";
}

async function discoverTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const seen = new Set();
  duplicateTabs = 0;
  candidates = [];
  for (const tab of tabs) {
    const id = redditPostId(tab.url);
    if (!id) continue;
    if (seen.has(id)) {
      duplicateTabs++;
      continue;
    }
    seen.add(id);
    candidates.push(Object.assign({}, tab, { redditPostId: id }));
  }
  renderCandidates(duplicateTabs);
  els.summary.textContent = candidates.length
    ? `Found ${candidates.length} unique Reddit post tab${candidates.length === 1 ? "" : "s"}.`
    : "No Reddit post tabs were found in this Chrome window.";
  els.counter.textContent = `0 / ${candidates.length}`;
  els.startBtn.disabled = candidates.length === 0;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("Scrape timed out after 5 minutes")),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

async function scrapeTab(tab) {
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["src/lib/parse.js", "src/content.js"],
  });
  const response = await withTimeout(
    chrome.tabs.sendMessage(tab.id, { type: "scrape" }),
    SCRAPE_TIMEOUT_MS
  );
  if (!response || !response.ok) {
    throw new Error((response && response.error) || "Scrape failed");
  }
  const result = response.result;
  const resultId = result && result.meta && String(result.meta.id).toLowerCase();
  if (resultId !== tab.redditPostId) {
    throw new Error("Tab navigated to a different Reddit post during export");
  }
  if (!Array.isArray(result.comments)) {
    throw new Error("Scrape returned an invalid comments list");
  }
  return result;
}

async function scrapeWithRetry(tab) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      setRow(tab.id, "running", attempt === 1 ? "Scraping…" : "Retrying…");
      return await scrapeTab(tab);
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) await delay(1200 * attempt);
    }
  }
  throw lastError;
}

async function runPool(items, worker, limit) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

function batchFilename() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `reddit_research_${stamp}_${batch.threads.length}-threads.json`;
}

function downloadBatch() {
  if (!batch) return;
  download(
    batchFilename(),
    JSON.stringify(batch, null, 2),
    "application/json;charset=utf-8"
  );
}

async function startBatch() {
  els.startBtn.disabled = true;
  els.downloadBtn.hidden = true;
  const settings = await getSettings();
  const threads = [];
  const failures = [];
  let completed = 0;
  let totalComments = 0;
  els.status.textContent = "Scraping open Reddit tabs…";

  await runPool(
    candidates,
    async (tab) => {
      try {
        const result = await scrapeWithRetry(tab);
        const filtered = filterForExport(result.meta, result.comments, settings);
        threads.push(
          Object.assign({}, result, {
            meta: filtered.post,
            comments: filtered.comments,
          })
        );
        totalComments += result.comments.length;
        setRow(tab.id, "done", `${result.comments.length} comments`);
      } catch (error) {
        const message = String((error && error.message) || error);
        failures.push({
          postId: tab.redditPostId,
          title: cleanTitle(tab),
          url: tab.url,
          attempts: MAX_ATTEMPTS,
          error: message,
        });
        setRow(tab.id, "failed", `Failed after ${MAX_ATTEMPTS} attempts`);
      } finally {
        completed++;
        els.counter.textContent = `${completed} / ${candidates.length}`;
        els.progressFill.style.width = `${Math.round(
          (completed / candidates.length) * 100
        )}%`;
      }
    },
    CONCURRENCY
  );

  threads.sort((a, b) => (a.meta.title || "").localeCompare(b.meta.title || ""));
  batch = {
    schemaVersion: 1,
    source: "reddit-comment-scraper",
    exportedAt: new Date().toISOString(),
    summary: {
      requested: candidates.length,
      duplicateTabs,
      succeeded: threads.length,
      failed: failures.length,
      totalComments,
    },
    threads,
    failures,
  };

  els.status.textContent = failures.length
    ? `Finished with ${failures.length} failure${failures.length === 1 ? "" : "s"}`
    : "Finished — batch JSON downloaded";
  els.downloadBtn.hidden = false;
  downloadBatch();
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "progress" || !sender.tab) return;
  const payload = message.payload || {};
  const label =
    payload.phase === "fetching"
      ? "Fetching…"
      : payload.phase === "parsing"
      ? `Parsed ${payload.loaded || 0}`
      : `Expanding ${payload.loaded || 0}`;
  setRow(sender.tab.id, "running", label);
});

els.startBtn.addEventListener("click", startBatch);
els.downloadBtn.addEventListener("click", downloadBatch);

discoverTabs();
