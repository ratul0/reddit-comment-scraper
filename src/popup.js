import {
  toCSV,
  toJSON,
  download,
  copyToClipboard,
  safeFilename,
} from "./lib/export.js";
import {
  getSettings,
  setSettings,
  getHistory,
  addToHistory,
  removeFromHistory,
  clearHistory,
} from "./lib/storage.js";

const els = {
  status: document.getElementById("status"),
  scrapeBtn: document.getElementById("scrapeBtn"),
  bulkBtn: document.getElementById("bulkBtn"),
  progressWrap: document.getElementById("progressWrap"),
  progressFill: document.getElementById("progressFill"),
  progressLabel: document.getElementById("progressLabel"),
  notice: document.getElementById("notice"),
  exportRow: document.getElementById("exportRow"),
  csvBtn: document.getElementById("csvBtn"),
  jsonBtn: document.getElementById("jsonBtn"),
  copyBtn: document.getElementById("copyBtn"),
  results: document.getElementById("results"),
  countChip: document.getElementById("countChip"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  panels: Array.from(document.querySelectorAll(".panel")),
  toggleGroup: document.getElementById("toggleGroup"),
  toggles: Array.from(document.querySelectorAll(".toggle")),
  historyList: document.getElementById("historyList"),
  statScrapes: document.getElementById("statScrapes"),
  statComments: document.getElementById("statComments"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),
};

let dataset = null; // { meta, comments, unloaded, scrapedAt }
let activeTab = null;
let settings = null; // export field toggles
let historyDirty = true; // re-render history list lazily when its tab opens

const COMMENTS_RE = /\/comments\/[a-z0-9]+/i;

function isRedditPost(url) {
  try {
    const u = new URL(url);
    return /(^|\.)reddit\.com$/.test(u.hostname) && COMMENTS_RE.test(u.pathname);
  } catch {
    return false;
  }
}

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.className =
    "status " +
    (kind === "ok"
      ? "status--ok"
      : kind === "bad"
      ? "status--bad"
      : "status--muted");
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function init() {
  activeTab = await getActiveTab();
  if (activeTab && isRedditPost(activeTab.url)) {
    const title = activeTab.title
      ? activeTab.title.replace(/\s*:\s*r\/.*$/, "")
      : "this post";
    setStatus(title, "ok");
    els.scrapeBtn.disabled = false;
  } else {
    setStatus(
      "Open a Reddit post (a /comments/ page) to scrape its thread.",
      "bad"
    );
    els.scrapeBtn.disabled = true;
  }
}

function relativeTime(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days < 30) return days + "d ago";
  const months = Math.floor(days / 30);
  if (months < 12) return months + "mo ago";
  return Math.floor(months / 12) + "y ago";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function buildComment(c) {
  const div = el("div", "comment");
  const indent = Math.min(c.depth, 8) * 14;
  div.style.marginLeft = indent + "px";
  div.style.borderLeftColor = c.depth > 0 ? "var(--border)" : "transparent";

  const meta = el("div", "comment__meta");
  const author = el(
    "span",
    "comment__author" + (c.is_submitter ? " op" : ""),
    (c.author || "[deleted]") + (c.is_submitter ? " (OP)" : "")
  );
  const score = el(
    "span",
    "comment__score",
    c.score == null ? "" : `${c.score} pts`
  );
  const time = el("span", null, relativeTime(c.created_utc));
  meta.append(author, score, time);

  const body = el("div", "comment__body", c.body);
  div.append(meta, body);
  return div;
}

function renderResults(data) {
  els.results.replaceChildren();
  const frag = document.createDocumentFragment();
  const maxRender = 1000;
  const list = data.comments.slice(0, maxRender);
  for (const c of list) frag.appendChild(buildComment(c));
  els.results.appendChild(frag);

  els.countChip.textContent = String(data.comments.length);
  els.countChip.classList.remove("hidden");

  const notices = [];
  if (data.comments.length > maxRender) {
    notices.push(
      `Showing first ${maxRender} of ${data.comments.length} comments in this view (all are included in exports).`
    );
  }
  if (data.unloaded > 0) {
    notices.push(
      `${data.unloaded} collapsed comment(s) were not loaded (expansion cap reached).`
    );
  }
  if (notices.length) {
    els.notice.textContent = notices.join(" ");
    els.notice.classList.remove("hidden");
  } else {
    els.notice.classList.add("hidden");
  }
}

function onProgress(p) {
  els.progressWrap.classList.remove("hidden");
  let pct = 0;
  if (p.total > 0) pct = Math.min(100, Math.round((p.loaded / p.total) * 100));
  else if (p.phase === "fetching") pct = 5;
  els.progressFill.style.width = pct + "%";
  const phaseLabel =
    p.phase === "fetching"
      ? "Fetching thread…"
      : p.phase === "parsing"
      ? "Parsing comments…"
      : "Expanding collapsed threads…";
  els.progressLabel.textContent =
    `${phaseLabel} ${p.loaded}` + (p.total ? ` / ~${p.total}` : "");
}

const progressListener = (msg) => {
  if (msg && msg.type === "progress") onProgress(msg.payload);
};

async function runScrape() {
  if (!activeTab) return;
  dataset = null;
  els.scrapeBtn.disabled = true;
  els.exportRow.classList.add("hidden");
  els.results.replaceChildren();
  els.notice.classList.add("hidden");
  els.countChip.classList.add("hidden");
  els.progressWrap.classList.remove("hidden");
  els.progressFill.style.width = "5%";
  els.progressLabel.textContent = "Injecting scraper…";

  chrome.runtime.onMessage.addListener(progressListener);

  try {
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      files: ["src/lib/parse.js", "src/content.js"],
    });

    const resp = await chrome.tabs.sendMessage(activeTab.id, { type: "scrape" });
    if (!resp || !resp.ok) {
      throw new Error((resp && resp.error) || "Scrape failed");
    }

    dataset = resp.result;
    els.progressFill.style.width = "100%";
    els.progressLabel.textContent = `Done — ${dataset.comments.length} comments`;
    renderResults(dataset);
    els.exportRow.classList.remove("hidden");
    setStatus(
      `r/${dataset.meta.subreddit} · ${dataset.meta.title || "post"}`,
      "ok"
    );
    try {
      await addToHistory(dataset);
      historyDirty = true;
    } catch (e) {
      // History persistence is best-effort; don't block the scrape result.
    }
  } catch (err) {
    setStatus("Error: " + ((err && err.message) || err), "bad");
    els.progressWrap.classList.add("hidden");
  } finally {
    chrome.runtime.onMessage.removeListener(progressListener);
    els.scrapeBtn.disabled = false;
  }
}

function flashBtn(btn, text) {
  const original = btn.textContent;
  btn.textContent = text;
  setTimeout(() => {
    btn.textContent = original;
  }, 1200);
}

els.scrapeBtn.addEventListener("click", runScrape);

els.bulkBtn.addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("src/batch.html") });
  window.close();
});

els.csvBtn.addEventListener("click", () => {
  if (!dataset) return;
  download(
    safeFilename(dataset.meta, "csv"),
    toCSV(dataset.meta, dataset.comments, settings),
    "text/csv;charset=utf-8"
  );
});

els.jsonBtn.addEventListener("click", () => {
  if (!dataset) return;
  download(
    safeFilename(dataset.meta, "json"),
    toJSON(
      dataset.meta,
      dataset.comments,
      {
        unloaded: dataset.unloaded,
        scrapedAt: dataset.scrapedAt,
      },
      settings
    ),
    "application/json;charset=utf-8"
  );
});

els.copyBtn.addEventListener("click", async () => {
  if (!dataset) return;
  try {
    await copyToClipboard(
      toJSON(
        dataset.meta,
        dataset.comments,
        {
          unloaded: dataset.unloaded,
          scrapedAt: dataset.scrapedAt,
        },
        settings
      )
    );
    flashBtn(els.copyBtn, "Copied!");
  } catch (e) {
    flashBtn(els.copyBtn, "Failed");
  }
});

// --- Tabs ---------------------------------------------------------------

function switchTab(name) {
  for (const tab of els.tabs) {
    tab.classList.toggle("tab--active", tab.dataset.tab === name);
  }
  for (const panel of els.panels) {
    panel.classList.toggle("hidden", panel.dataset.panel !== name);
  }
  if (name === "history" && historyDirty) renderHistory();
}

for (const tab of els.tabs) {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
}

// --- Settings -----------------------------------------------------------

function renderToggles() {
  for (const btn of els.toggles) {
    const on = settings[btn.dataset.setting] !== false;
    btn.classList.toggle("toggle--active", on);
    btn.setAttribute("aria-pressed", String(on));
  }
}

async function initSettings() {
  settings = await getSettings();
  renderToggles();
}

els.toggleGroup.addEventListener("click", async (e) => {
  const btn = e.target.closest(".toggle");
  if (!btn) return;
  const key = btn.dataset.setting;
  settings = Object.assign({}, settings, { [key]: settings[key] === false });
  renderToggles();
  try {
    await setSettings(settings);
  } catch (err) {
    // ignore persistence failure; in-memory state still applies this session
  }
});

// --- History ------------------------------------------------------------

function buildHistoryItem(entry) {
  const item = el("div", "history-item");

  const main = el("div", "history-item__main");
  main.appendChild(
    el("div", "history-item__title", entry.meta.title || "(untitled post)")
  );
  const count = (entry.comments && entry.comments.length) || 0;
  const sub = `r/${entry.meta.subreddit || "?"} · ${count} comments · ${relativeTime(
    entry.savedAt
  )}`;
  main.appendChild(el("div", "history-item__sub", sub));

  const actions = el("div", "history-item__actions");
  const viewBtn = el("button", "history-item__btn", "View");
  viewBtn.addEventListener("click", () => viewHistory(entry));
  const delBtn = el(
    "button",
    "history-item__btn history-item__btn--danger",
    "Delete"
  );
  delBtn.addEventListener("click", async () => {
    await removeFromHistory(entry.key);
    renderHistory();
  });
  actions.append(viewBtn, delBtn);

  item.append(main, actions);
  return item;
}

async function renderHistory() {
  const list = await getHistory();
  els.historyList.replaceChildren();
  const frag = document.createDocumentFragment();
  let totalComments = 0;
  for (const entry of list) {
    totalComments += (entry.comments && entry.comments.length) || 0;
    frag.appendChild(buildHistoryItem(entry));
  }
  els.historyList.appendChild(frag);
  els.statScrapes.textContent = String(list.length);
  els.statComments.textContent = String(totalComments);
  historyDirty = false;
}

function viewHistory(entry) {
  dataset = {
    meta: entry.meta,
    comments: entry.comments || [],
    unloaded: entry.unloaded || 0,
    scrapedAt: entry.scrapedAt || null,
  };
  renderResults(dataset);
  els.exportRow.classList.remove("hidden");
  setStatus(
    `r/${dataset.meta.subreddit} · ${dataset.meta.title || "post"}`,
    "ok"
  );
  switchTab("scrape");
}

els.clearHistoryBtn.addEventListener("click", async () => {
  await clearHistory();
  renderHistory();
});

initSettings();
init();
