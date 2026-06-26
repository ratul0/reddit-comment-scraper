/*
 * Content script, injected on demand via chrome.scripting.executeScript
 * (together with src/lib/parse.js) from the popup.
 *
 * Runs in the Reddit page context, so fetches to reddit.com are same-origin
 * and carry the user's cookies. Reports progress and the final dataset back
 * to the popup.
 */
(function () {
  "use strict";

  // Guard against double injection re-registering the listener.
  if (globalThis.__redditScraperContentLoaded) return;
  globalThis.__redditScraperContentLoaded = true;

  const COMMENTS_RE = /\/comments\/([a-z0-9]+)/i;

  function isCommentsPage() {
    return COMMENTS_RE.test(location.pathname);
  }

  async function scrape(sendProgress) {
    const P = globalThis.RedditScraperParse;
    if (!P) throw new Error("Parser library not loaded");
    if (!isCommentsPage()) throw new Error("Not a Reddit post page");

    const path = location.pathname.replace(/\/+$/, "");
    const jsonUrl = `${location.origin}${path}.json?limit=500&raw_json=1`;

    sendProgress({ phase: "fetching", loaded: 0, total: 0 });

    const res = await fetch(jsonUrl, { credentials: "include" });
    if (!res.ok) throw new Error("Failed to fetch thread JSON: HTTP " + res.status);
    const data = await res.json();

    if (!Array.isArray(data) || data.length < 2) {
      throw new Error("Unexpected response shape from Reddit");
    }

    const postListing = data[0];
    const commentsListing = data[1];
    const postChild =
      postListing &&
      postListing.data &&
      postListing.data.children &&
      postListing.data.children[0];
    const post = postChild && postChild.data;
    if (!post) throw new Error("Could not read post metadata");

    const meta = {
      id: post.id,
      title: post.title,
      subreddit: post.subreddit,
      author: post.author,
      url: P.absolutePermalink(post.permalink),
      score: typeof post.score === "number" ? post.score : null,
      num_comments:
        typeof post.num_comments === "number" ? post.num_comments : null,
    };

    const { comments, moreStubs } = P.flattenComments(commentsListing);
    sendProgress({
      phase: "parsing",
      loaded: comments.length,
      total: meta.num_comments || comments.length,
    });

    // Build a depth lookup so flat morechildren results can be nested correctly.
    const depthById = {};
    depthById["t3_" + post.id] = -1;
    for (const c of comments) depthById["t1_" + c.id] = c.depth;

    const linkId = "t3_" + post.id;
    const moreResult = await P.fetchMore(
      linkId,
      moreStubs,
      { maxBatches: 50, depthById },
      (n) => {
        sendProgress({
          phase: "expanding",
          loaded: comments.length + n,
          total: meta.num_comments || comments.length + n,
        });
      }
    );

    const all = comments.concat(moreResult.comments);

    return {
      meta,
      comments: all,
      unloaded: moreResult.unloaded,
      scrapedAt: new Date().toISOString(),
    };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== "scrape") return;
    scrape((p) => {
      try {
        chrome.runtime.sendMessage({ type: "progress", payload: p });
      } catch (e) {
        /* popup may have closed; ignore */
      }
    })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) =>
        sendResponse({ ok: false, error: String((err && err.message) || err) })
      );
    return true; // keep the message channel open for the async response
  });
})();
