<p align="center">
  <img src="icons/icon128.png" alt="xAdBlock logo" width="128" height="128">
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/xadblock/iaofjojgeafcnoilbkkoimgmbdiefngg">
    <img src="https://img.shields.io/chrome-web-store/v/iaofjojgeafcnoilbkkoimgmbdiefngg?label=Chrome%20Web%20Store&style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store version">
  </a>
</p>

# xAdBlock

A Chrome Manifest V3 extension that removes promoted posts and promoted trends on X (x.com), with two operating modes:

- **Active** — blocks X's ad-tracking sidecars and strips promoted entries out of timeline GraphQL responses before X renders them, plus DOM hiding as a fallback.
- **Passive** — lets ads and their sidecars load normally, then hides promoted posts and trends in the DOM.

Updated for the redesigned X frontend rolled out on **2026-12-20**; the previous 2026-12-17 markup is still supported.

<p align="center">
  <img src="store/screenshots/01-active-mode.png" alt="xAdBlock Active mode overview" width="820">
</p>

<p align="center"><sub>Active mode at a glance: promoted entries removed before render, sidecars blocked, organic timeline intact.</sub></p>

## Modes

| Mode | DOM hiding | Ad-tracking sidecars | GraphQL response filtering | What loads |
| --- | --- | --- | --- | --- |
| **Active** | Yes | Blocked (DNR) | Yes — promoted entries stripped before X sees the response | No promoted-post DOM, no ad media, no impression/measurement requests |
| **Passive** | Yes | Allowed | No | Ads and sidecars load normally, then are hidden in the DOM |
| **Off** | No | Allowed | No | Normal X experience |

<p align="center">
  <img src="store/screenshots/03-two-modes.png" alt="Active mode compared with Passive mode" width="860">
</p>

<p align="center"><sub>Active filters and blocks before render; Passive only hides promoted content in the page.</sub></p>

The popup has an **Enable xAdBlock** switch plus an **Active / Passive** mode selector. Off disables hiding, response filtering, and the sidecar-blocking ruleset. Mode and switch state are stored in `chrome.storage.local`.

Active mode consists of three layers:

1. **MAIN-world response filter** (`content/page-hook.js`): wraps `XMLHttpRequest` and `fetch` before X's client code runs. It matches both GraphQL hosts (`x.com/i/api/graphql/...` and `api.x.com/graphql/...`) and removes promoted timeline entries before X reads the response. In Active mode, only responses on X/Twitter hosts are touched.
2. **Declarative Net Request rules** (`rules/ads.json`): block the ad-impression sidecar on both `x.com` and `api.x.com`, and the `ads-api.x.com` measurement path, while Active mode is on. The background service worker enables or disables the ruleset whenever the switch or mode changes.
3. **DOM hiding** (`content/content.js`): remains active in both Active and Passive modes as a fallback for any promoted post or promoted trend that reaches the DOM. It supports both the old and the new X markup.

<p align="center">
  <img src="docs/images/architecture.png" alt="Diagram of the three Active mode layers" width="900">
</p>

<p align="center"><sub>The three Active mode layers, plus the local popup and storage loop that keeps the ruleset in sync.</sub></p>

## How X serves ads

### New frontend (observed 2026-12-20)

**Rendered DOM**

- Top-level timeline posts are `<li><div role="article"><article>` with no `data-testid="tweet"`, no `cellInnerDiv`, and no `placementTracking`.
- Promoted posts are normal top-level articles with an **`Ad` link in the header row**: `<a id="…-promoted" href="/advertiser">Ad</a>`, placed beside the `More` menu button (`[data-slot="xds-menu-trigger"]`).
- Promoted trends in the sidebar carry `[data-icon="icon-promoted-square-fill"]` and a `data-href` containing `src=promoted_trend_click`.
- Promoted posts in status/reply threads use the same article markup and are covered by `TweetDetail` response filtering and the DOM fallback.

**Detection rule**

- Find the header row as the lowest common ancestor of `[data-post-avatar]` and the `More` button.
- Hide a top-level article when that header row contains `a[id$="-promoted"]`, or when a header label matches the localized ad-label set outside the author block (`[data-anchor-to-hovered-child]`, `[id$="-author"]`).
- This avoids false positives for organic posts whose body or display name is exactly `Ad`.
- Hide the article's virtualized `<li>` (when it contains only that one top-level post), its `role="article"` wrapper, and the article itself.
- For promoted trends, hide the enclosing `<li>` of the promoted icon/link.

**Network**

| Request | Role |
| --- | --- |
| `POST https://api.x.com/graphql/<hash>/HomeTimeline` | Home timeline (via `fetch`). Entries live at `data.home.home_timeline_urt.instructions[].entries[]`. |
| `POST https://api.x.com/graphql/<hash>/TweetDetail` | Status page and replies (via `fetch`). |
| `GET https://api.x.com/graphql/<hash>/exploreSidebarQuery` | Sidebar trends (including promoted entries). |
| `POST https://api.x.com/1.1/promoted_content/log.json` | **Ad impression sidecar** (blocked by DNR in Active mode). |
| `POST https://api.x.com/1.1/flow/timeline.json` | General client telemetry; not ad-specific and not blocked. |

<p align="center">
  <img src="store/screenshots/02-active-blocking.png" alt="Active mode blocking X ad sidecars and filtering timeline responses" width="820">
</p>

<p align="center"><sub>Network view: the two sidecar patterns are blocked while timeline responses are filtered.</sub></p>

**Active-mode response findings**

- A new `HomeTimeline` response contained 37 entries, 9 of them promoted, each with `entry_id: "promoted-tweet-…"` and `content.itemContent.promotedMetadata`. The filter removed all 9 while leaving all organic entries (including fields such as `quick_promote_eligibility`) untouched.
- A fresh live `HomeTimeline` fetch had 6 promoted entries removed; `filteredAttr=6`, 0 ad rows in the DOM, and 10 organic posts rendered normally.
- On a status page, the new `TweetDetail` response had 5 promoted entries removed and `exploreSidebarQuery` had 1; total `filteredAttr=12`, 0 ad rows, and 7 organic comments rendered.

### Legacy frontend (observed 2026-12-17)

- Posts were `article[data-testid="tweet"]` inside `[data-testid="cellInnerDiv"]`.
- Promoted posts carried an exact `Ad` leaf in the header row next to `[data-testid="User-Name"]` and `[data-testid="caret"]`, and/or were wrapped in `div[data-testid="placementTracking"]` with `*-impression-pixel` markers.
- Promoted sidebar trends were `[data-testid="trend"]` entries containing a `Promoted by …` label.
- Timeline GraphQL was served from `https://x.com/i/api/graphql/<hash>/HomeTimeline` and `/TweetDetail` over XHR, with `entryId` (camelCase) values such as `promoted-tweet-…` and `promotedMetadata`.
- The old impression sidecar was `POST https://x.com/i/api/1.1/promoted_content/log.json`; the DNR rule covers both old and new hosts.

## Install

### Chrome Web Store

Install xAdBlock from the Chrome Web Store:

https://chromewebstore.google.com/detail/xadblock/iaofjojgeafcnoilbkkoimgmbdiefngg

### Manual install (unpacked)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder (the folder containing `manifest.json`).
4. Reload any open x.com tab (or open a new one) so the content scripts are injected.
5. Pin **xAdBlock** from the extensions menu and click its icon to open the popup.

> If `xAdBlock` was already loaded while these files were edited, click **Reload** on its card in `chrome://extensions`, then refresh open x.com tabs.

## Popup

- **Enable xAdBlock** — master On/Off switch. Off removes hiding classes, stops response filtering, and disables the sidecar-blocking ruleset.
- **Mode** — `Active` (block + hide) or `Passive` (hide only). Active mode enables the response filter and the sidecar ruleset; Passive lets network traffic through and only hides elements.
- **Ads blocked** — lifetime total in `chrome.storage.local`. Counts promoted posts/trends hidden in the DOM plus promoted entries stripped from GraphQL responses.
- **On this page** — promoted posts/trends hidden on the current tab plus promoted entries filtered from responses on this page.
- **Ad tracking sidecars** — shows **Blocked** when Active mode is on and **Allowed** in Passive/Off.
- **Reset total** — sets the lifetime counter back to 0.

<p align="center">
  <img src="docs/images/popup-annotated.png" alt="Annotated xAdBlock toolbar popup" width="900">
</p>

<p align="center"><sub>Popup controls and what each one affects.</sub></p>

## Test

<p align="center">
  <img src="docs/images/test-coverage.png" alt="Fixture coverage and live Chrome verification summary" width="900">
</p>

<p align="center"><sub>Fixture matrix and recorded live checks from Chrome 154 on 2026-12-26.</sub></p>

### Offline fixture

`tests/fixture.html` reproduces both the legacy markup and the redesigned 2026-12-20 markup. It checks old and new promoted posts, promoted trends, an ad interleaved in comments, and organic false-positive traps (body text `Ad`, display name `Ad`, mention of `Sponsored`, normal posts, normal trends).

```bash
cd /path/to/xAdBlock
python3 -m http.server 8765
# open http://127.0.0.1:8765/tests/fixture.html
```

The page title becomes `xAdBlock fixture: PASS` when every case behaves as expected.

### Active mode checks

1. Reload the extension in `chrome://extensions` and refresh `https://x.com/home`. The popup should show **Active** / **Blocking + hiding**.
2. Promoted posts marked `Ad` should be absent; organic posts remain and the timeline is populated. The page count includes promoted entries stripped from GraphQL responses.
3. Open a post with replies and scroll. Promoted replies should be filtered or hidden.
4. In DevTools → Console, `document.documentElement.getAttribute('data-xadblock-filtered')` should be greater than 0 after loading timeline responses in Active mode.
5. The new sidecar (`api.x.com/1.1/promoted_content/log.json`) should not succeed in the Network panel while Active mode is on.
6. Toggle the popup switch Off: ads reappear, the attribute stops filtering, and the sidecar ruleset is disabled. Toggle On again.

### Passive mode checks

1. In the popup, choose **Passive**. The status pill should show **Passive**, and **Ad tracking sidecars** should show **Allowed**.
2. Refresh `https://x.com/home` and scroll. Promoted posts still load over the network, but the DOM hider hides them; `data-xadblock-filtered` should not increase.
3. Switch back to **Active** and refresh for full network blocking.

### Static checks

```bash
node --check content/content.js
node --check content/page-hook.js
node --check popup/popup.js
node --check background.js
python3 -m json.tool manifest.json > /dev/null
python3 -m json.tool rules/ads.json > /dev/null
```

## Files

| Path | Purpose |
| --- | --- |
| `manifest.json` | Chrome MV3 manifest: isolated + MAIN-world content scripts, storage, DNR, popup, icons, service worker. |
| `content/page-hook.js` | MAIN-world Active-mode XHR/fetch response filter for old and new GraphQL hosts; updates `data-xadblock-filtered`. |
| `content/content.js` | DOM ad/trend detection and hiding for old and new X markup, mode attribute, page stats, storage toggle, popup messages. |
| `content/content.css` | `.xadblock-hidden { display: none !important; }`. |
| `rules/ads.json` | `declarativeNetRequest` rules blocking `promoted_content/log.json` on X/Twitter domains (including `api.x.com`) and `/measurement/` on `ads-api.x.com`; enabled in Active mode. |
| `background.js` | Service worker that enables/disables the DNR ruleset based on `enabled` and `mode`. |
| `popup/popup.html`, `popup/popup.css`, `popup/popup.js` | Toolbar popup with enable switch, Active/Passive selector, lifetime counter, current-page counter, sidecar status, reset. |
| `icons/icon16.png` … `icon128.png` | Extension icons (generated by `tools/make_icons.py`). |
| `tests/fixture.html` | Offline DOM detector/false-positive fixture for legacy and new markup. |
| `tools/make_icons.py` | Regenerates the icons with Pillow. |
| `store/` | Chrome Web Store screenshots and promo tiles. |
| `docs/images/` | Custom README diagrams: architecture, annotated popup, test coverage, and privacy overview. |
| `tools/make_store_assets.ps1` | Regenerates the Chrome Web Store assets and README diagrams. |

## Limitations and notes

- **Active mode** filters new GraphQL responses as they arrive. Switching from Passive to Active affects subsequent responses; refresh the tab for full effect on already-loaded content. Promoted posts are removed from the timeline response before X renders them; the response bodies themselves are still received over the network (only promoted entries are stripped).
- **Passive mode on the new frontend**: X's virtualized timeline positions rows with fixed `translateY` offsets and only re-lays out on its own render cycle. Hiding an ad row with `display:none` therefore hides the ad but may leave a row-sized gap in Passive mode. Active mode avoids gaps by removing promoted entries before render.
- X changes DOM attributes and GraphQL response shapes over time. If a future update breaks detection, the MAIN-world filter can be adapted to the new response shape and the DOM fallback to the new header markup; update `content/page-hook.js` / `content/content.js`.
- The filter checks GraphQL responses for promoted markers before parsing; responses without promo markers (and malformed JSON) are passed through untouched.
- The header ad-label set includes common locales; the new frontend's `id$="-promoted"` link and the trend icon/`promoted_trend_click` markers are language-independent.
- The counter counts each promoted placement hidden/filtered (a re-rendered ad can count more than once), not unique advertisers.
- Promoted "Who to follow" account suggestions were not present during testing; promoted items carrying the tracked icon/link markers are hidden if encountered.
- Not affiliated with or endorsed by X Corp.

## Privacy

xAdBlock makes no network requests of its own. Data stored locally in `chrome.storage.local`: the `enabled` boolean, the `mode` string (`active`/`passive`), and the `blockedCount` integer. The page filter processes timeline responses in page memory only.

<p align="center">
  <img src="docs/images/privacy-local-only.png" alt="xAdBlock local-only privacy design" width="900">
</p>

<p align="center"><sub>What xAdBlock processes, what it stores, and what it never sends.</sub></p>
