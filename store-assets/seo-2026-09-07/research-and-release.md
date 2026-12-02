# Store listing update

Research date: 2026-09-07. Extension ID: boelpejhcjaadefljbmgecklannljajn.

## Keyword evidence

Used OpenSEO through ego-browser, with United States selected, English results, default Google volumes, and clickstream refinement off. Two sequential searches: `reddit comment scraper` and `export reddit comments`. Trend charts cover August 2025 through July 2026. Raw results are saved alongside this file.

| Keyword | Reported monthly US Google volume |
| --- | ---: |
| reddit comment scraper | 90 |
| reddit comment exporter | 70 |
| reddit comment scraper chrome extension | 30 |
| export reddit comments | 20 |
| export reddit post and comments | 10 |

These estimates are not Chrome Web Store searches or global demand. Advertising competition and OpenSEO scores do not measure Chrome Web Store ranking difficulty. Similar phrases can share grouped volume, so do not add them together.

The scraper SERP included a competing Chrome listing first, with a different extension ID, ahjjidbbielmekkaklabocljkljbmnlm. Export searches included products emphasizing CSV, JSON, and Excel. This supports retaining the specific scraper name, adding the export formats, and including exporter wording naturally in the opening description. It does not establish a ranking improvement.

Sources: [OpenSEO research](https://app.openseo.so/p/ef50ab11-7856-415f-8f24-60bf97329cbf/keywords), [extension listing](https://chromewebstore.google.com/detail/boelpejhcjaadefljbmgecklannljajn).

## Changes

- Title: Reddit Comment Scraper - CSV & JSON Export
- Summary: Export Reddit comments to CSV or JSON. Save a single thread or bulk-export open Reddit tabs for research, directly in your browser.
- Description: see description.txt. Shortened from 3,987 to 2,483 characters, with export steps, bulk JSON distinction, local processing, collection limits, and independent-tool disclosure.
- New speech-bubble/download icon in the store and extension package.
- Version 1.1.1, with no application or permission changes.
- Retained Developer Tools and English. No invented homepage or support URL, and no analytics opt-in.

## Validation

Downloaded the published 1.1.0 CRX from the authenticated dashboard. Every src file exactly matches the local source. Its manifest differs from the original local manifest only by Google's injected update_url. The 1.1.1 ZIP contains manifest.json, src files, and icons only.

Title is 42 characters; summary is 131 characters. Manifest validation, JavaScript syntax checks, and git diff --check passed. Inspected the generated 128px icon. No live Reddit scrape test was needed for unchanged application code. Google review and public activation must be verified separately from successful upload.

## Artwork

Built-in image_gen tool used. Master: ../logo-master.png. Derived 16, 48, and 128 pixel files are in ../../icons. Resize script uses macOS sips.

Final generation prompt:

Use case: logo-brand
Asset type: square Chrome extension icon for Reddit Comment Scraper, a tool that exports discussion comments.
Primary request: Create one polished minimal logo: a bold white speech bubble with a simple downward download arrow cut through its center, on a solid dark background. Clean geometric silhouette, generous padding, strong contrast, readable at 16 pixels. Flat vector-like graphic, centered, square canvas. No lettering, no mascot, no Reddit logo, no gradients, no shadows, no mockup, no border, no fine detail. The logo should occupy approximately 75 percent of the square width. Deliver a single finished icon.

## Follow-up measurement

Starting dashboard user count: 14. Compare store impressions, installs, and install conversion across comparable periods after approval. Keyword relevance and clearer artwork are hypotheses to test; increased reach is not yet measured.

Final artwork correction prompt, built-in image_gen edit using the first generated icon:

Edit this icon for final production. Keep the white speech bubble and dark download arrow concept. Replace the entire background with a perfectly uniform fully opaque deep navy #111827 square, reaching every edge and corner. Remove ALL transparency, halo, shadows, gradients and irregular corner shapes. Make the speech bubble uniformly pure white, with simple crisp edges. Center this same mark at 75% of the canvas width, leaving even navy padding. Flat minimalist two-color logo, only white and deep navy. No text. The output must be an opaque square icon.

The first draft showed corner artifacts on the white dashboard and was replaced before submission. Final master and all packaged sizes use the corrected image.

Dashboard baseline for August 8 through September 5, 2026: 32 page views and 236 impressions across the Chrome Web Store. See impressions-baseline.txt. These are pre-change results.

## Submission result

Version 1.1.1 submitted successfully. Dashboard confirmed Pending review and Item submitted. Automatic publication after approval was checked at submission. This is not yet approval or public activation. Final icon upload was verified visually in the dashboard; all three packaged icon sizes are opaque PNGs. Source changes remain uncommitted locally.
