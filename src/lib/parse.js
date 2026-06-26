/*
 * Reddit thread parsing helpers.
 *
 * This file is loaded in TWO different ways:
 *   1. Injected into the Reddit page via chrome.scripting.executeScript as a
 *      plain (non-module) file. It therefore must NOT use `import`/`export`.
 *      It exposes its API on `globalThis.RedditScraperParse`.
 *   2. (Optionally) imported for unit checking.
 *
 * Keeping everything inside an IIFE that attaches to globalThis makes the same
 * file safe to inject repeatedly and easy to consume from the content script.
 */
(function () {
  "use strict";

  function isoFromUtc(utc) {
    if (utc == null) return "";
    const ms = Number(utc) * 1000;
    if (!Number.isFinite(ms)) return "";
    return new Date(ms).toISOString();
  }

  function absolutePermalink(permalink) {
    if (!permalink) return "";
    if (/^https?:\/\//i.test(permalink)) return permalink;
    return "https://www.reddit.com" + permalink;
  }

  // Normalize a raw t1 comment `data` object into our flat schema.
  function pickComment(data, depth) {
    return {
      id: data.id,
      parent_id: data.parent_id,
      depth: depth,
      author: data.author,
      body: typeof data.body === "string" ? data.body : "",
      score: typeof data.score === "number" ? data.score : null,
      created_utc: isoFromUtc(data.created_utc),
      permalink: absolutePermalink(data.permalink),
      is_submitter: !!data.is_submitter,
    };
  }

  // Recursively walk a children array of a comment listing, collecting
  // flattened comments (in thread order) and any `more` stubs encountered.
  function walkChildren(children, depth, out, moreStubs) {
    if (!Array.isArray(children)) return;
    for (const child of children) {
      if (!child || !child.kind) continue;

      if (child.kind === "more") {
        const m = child.data || {};
        moreStubs.push({
          parent_id: m.parent_id,
          children: Array.isArray(m.children) ? m.children.slice() : [],
          count: typeof m.count === "number" ? m.count : 0,
          depth: depth,
        });
        continue;
      }

      if (child.kind === "t1") {
        const data = child.data || {};
        out.push(pickComment(data, depth));
        const replies = data.replies;
        if (replies && replies.data && Array.isArray(replies.data.children)) {
          walkChildren(replies.data.children, depth + 1, out, moreStubs);
        }
      }
    }
  }

  // Flatten the comments Listing (element [1] of the permalink .json response).
  function flattenComments(commentsListing) {
    const out = [];
    const moreStubs = [];
    const children =
      commentsListing && commentsListing.data && commentsListing.data.children;
    walkChildren(children, 0, out, moreStubs);
    return { comments: out, moreStubs };
  }

  // Expand `more` stubs via /api/morechildren, capped by opts.maxBatches.
  // Returns { comments: [...], unloaded: <count of comments not fetched> }.
  //
  // depthById maps a full thing name ("t1_xxx" / "t3_xxx") -> depth so that
  // comments returned flat by morechildren can be assigned a nesting depth.
  async function fetchMore(linkId, moreStubs, opts, onProgress) {
    const cap = (opts && opts.maxBatches) || 50;
    const depthById = (opts && opts.depthById) || {};
    const batchSize = (opts && opts.batchSize) || 100;

    const collected = [];
    let unloaded = 0;
    let batches = 0;

    // Work queue of { children: [ids], count, depth }.
    const queue = Array.isArray(moreStubs) ? moreStubs.slice() : [];

    const remainingFromQueue = () => {
      let n = 0;
      for (const q of queue) {
        n += q.count || (q.children ? q.children.length : 0);
      }
      return n;
    };

    while (queue.length) {
      const stub = queue.shift();
      let ids = Array.isArray(stub.children) ? stub.children.slice() : [];

      // A `more` stub with no children ids = "continue this thread" link.
      if (!ids.length) {
        unloaded += stub.count || 0;
        continue;
      }

      while (ids.length) {
        if (batches >= cap) {
          unloaded += ids.length + remainingFromQueue();
          return { comments: collected, unloaded };
        }

        const batch = ids.splice(0, batchSize);
        batches++;

        let things = [];
        try {
          const url =
            "https://www.reddit.com/api/morechildren.json?api_type=json&raw_json=1" +
            "&link_id=" +
            encodeURIComponent(linkId) +
            "&children=" +
            encodeURIComponent(batch.join(","));
          const res = await fetch(url, { credentials: "include" });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const json = await res.json();
          things =
            (json && json.json && json.json.data && json.json.data.things) || [];
        } catch (e) {
          unloaded += batch.length;
          continue;
        }

        for (const t of things) {
          if (!t || !t.kind) continue;
          if (t.kind === "more") {
            const m = t.data || {};
            queue.push({
              parent_id: m.parent_id,
              children: Array.isArray(m.children) ? m.children.slice() : [],
              count: typeof m.count === "number" ? m.count : 0,
              depth: stub.depth,
            });
          } else if (t.kind === "t1") {
            const d = t.data || {};
            const parentDepth = depthById[d.parent_id];
            const depth =
              parentDepth != null ? parentDepth + 1 : stub.depth || 0;
            depthById["t1_" + d.id] = depth;
            collected.push(pickComment(d, depth));
          }
        }

        if (typeof onProgress === "function") onProgress(collected.length);
      }
    }

    return { comments: collected, unloaded };
  }

  globalThis.RedditScraperParse = {
    isoFromUtc,
    absolutePermalink,
    pickComment,
    flattenComments,
    fetchMore,
  };
})();
