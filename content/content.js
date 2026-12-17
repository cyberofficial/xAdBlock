/* xAdBlock — hides promoted posts and promoted trends on X (x.com).
 *
 * Supports both X frontends observed so far:
 *   - Old (2026-12-17): article[data-testid="tweet"], placementTracking,
 *     cellInnerDiv, [data-testid="trend"].
 *   - New (2026-12-20): top-level li > div[role="article"] > article, a header
 *     link a[id$="-promoted"] for ads, and sidebar promoted entries marked by
 *     data-icon="icon-promoted-square-fill" or src=promoted_trend_click.
 *
 * Ads are detected in the header row only, so an organic post whose body or
 * display name is "Ad" is not hidden.
 */
(() => {
  'use strict';

  const NS_KEY = '__xAdBlock';
  if (globalThis[NS_KEY] && globalThis[NS_KEY].initialized) return;

  const HIDDEN_CLASS = 'xadblock-hidden';
  const SWEEP_DELAY_MS = 120;
  const SWEEP_INTERVAL_MS = 1000;
  const MODE_ATTR = 'data-xadblock-mode';
  const FILTERED_ATTR = 'data-xadblock-filtered';

  // Exact, whitespace-normalized, case-insensitive header labels for promoted
  // posts. Add more locales here if X uses a different word in your language.
  const AD_LABEL_TEXTS = new Set([
    'ad', 'promoted', 'sponsored',
    'anzeige', 'werbung',
    'publicidad', 'anuncio', 'patrocinado',
    'pub', 'sponsorisé', 'sponsorizzato', 'pubblicità',
    'advertentie', 'gesponsord', 'reklame',
    'реклама', '広告', 'プロモーション', '광고', '广告', '推广'
  ]);

  const PROMOTED_TREND_RE = /^(promoted(?:\s+by\s+.+)?|sponsored(?:\s+by\s+.+)?|ad)$/i;

  const hasStorage =
    typeof chrome !== 'undefined' &&
    chrome.storage &&
    chrome.storage.local;

  let initialized = false;
  let enabled = true;
  let mode = 'active';
  let pageFiltered = 0;
  let lastFilteredTotal = 0;
  let sweepTimer = 0;
  let flushTimer = 0;
  let pendingCount = 0;
  let flushBusy = false;
  let hiddenTargets = new Set();
  const countedArticles = new WeakSet();
  const countedTrends = new WeakSet();

  const normalize = (value) => (value || '').replace(/\s+/g, ' ').trim();

  function lowestCommonAncestor(a, b) {
    if (!a || !b) return null;
    const ancestors = new Set();
    for (let node = a; node; node = node.parentElement) ancestors.add(node);
    for (let node = b; node; node = node.parentElement) {
      if (ancestors.has(node)) return node;
    }
    return null;
  }

  function isCandidateArticle(article) {
    if (!article || article.tagName !== 'ARTICLE') return false;
    // Old frontend post.
    if (article.getAttribute('data-testid') === 'tweet') return true;
    // New frontend post: <li><div role="article"><article ...>.
    return !!article.parentElement &&
      article.parentElement.getAttribute('role') === 'article';
  }

  function allCandidateArticles(root = document) {
    return [...root.querySelectorAll('article')].filter(isCandidateArticle);
  }

  // --- Old frontend detection (2026-12-17) ---

  function hasAdLabelInHeader(article) {
    const userName = article.querySelector('[data-testid="User-Name"]');
    if (!userName) return false;

    const checkRow = (row) => {
      if (!row || row === article) return false;
      for (const el of row.querySelectorAll('span, div')) {
        if (el.children.length > 0) continue;
        if (userName.contains(el)) continue;
        if (AD_LABEL_TEXTS.has(normalize(el.textContent).toLowerCase())) return true;
      }
      return false;
    };

    const caret = article.querySelector('[data-testid="caret"]');
    if (caret) {
      const row = lowestCommonAncestor(userName, caret);
      if (row && row !== article) return checkRow(row);
    }

    let ancestor = userName;
    for (let depth = 0; depth < 4 && ancestor && ancestor !== article; depth++) {
      ancestor = ancestor.parentElement;
      if (!ancestor || ancestor === article) break;
      for (const el of ancestor.querySelectorAll('span, div')) {
        if (el.children.length > 0) continue;
        if (userName.contains(el)) continue;
        if (el.closest('[data-testid="tweetText"], [data-testid="videoPlayer"], [data-testid="User-Name"]')) continue;
        if (AD_LABEL_TEXTS.has(normalize(el.textContent).toLowerCase())) return true;
      }
    }
    return false;
  }

  function isPromotedWrapper(article) {
    const wrapper = article.closest('[data-testid="placementTracking"]');
    if (!wrapper) return false;
    if (wrapper.querySelector('[data-testid$="-impression-pixel"]')) return true;
    return article.parentElement === wrapper;
  }

  // --- New frontend detection (2026-12-20) ---

  function hasNewAdBadge(article) {
    const avatar = article.querySelector('[data-post-avatar]');
    const menu = article.querySelector('[data-slot="xds-menu-trigger"]');
    const headerRow = lowestCommonAncestor(avatar, menu);
    const inHeaderRow = (el) => !!(headerRow && headerRow !== article && headerRow.contains(el));

    const promotedLink = article.querySelector('a[id$="-promoted"]');
    const ownPromotedLink = promotedLink && promotedLink.closest('article') === article
      ? promotedLink : null;
    if (ownPromotedLink) {
      if (inHeaderRow(ownPromotedLink)) return true;
      if (!ownPromotedLink.closest('[data-testid="tweetText"]') &&
          AD_LABEL_TEXTS.has(normalize(ownPromotedLink.textContent).toLowerCase())) {
        return true;
      }
    }

    if (headerRow && headerRow !== article) {
      for (const el of headerRow.querySelectorAll('span, div, a')) {
        if (el.children.length > 0) continue;
        if (el.closest('[data-anchor-to-hovered-child], [id$="-author"], [data-testid="User-Name"]')) continue;
        if (AD_LABEL_TEXTS.has(normalize(el.textContent).toLowerCase())) return true;
      }
    }
    return false;
  }

  function isPromotedArticle(article) {
    if (!isCandidateArticle(article)) return false;
    return hasAdLabelInHeader(article) || isPromotedWrapper(article) || hasNewAdBadge(article);
  }

  // --- Promoted trends ---

  function isPromotedTrend(item) {
    if (!item) return false;
    if (item.getAttribute && item.getAttribute('data-testid') === 'trend') {
      for (const el of item.querySelectorAll('span, div')) {
        if (el.children.length > 0) continue;
        if (PROMOTED_TREND_RE.test(normalize(el.textContent))) return true;
      }
      return false;
    }
    if (item.matches && item.matches('[data-href*="promoted_trend_click"]')) return true;
    if (item.querySelector && item.querySelector('[data-icon="icon-promoted-square-fill"], [data-href*="promoted_trend_click"]')) {
      return true;
    }
    return false;
  }

  function isTrendTarget(el) {
    if (!el) return false;
    if (isPromotedTrend(el)) return true;
    // Fallback for a sidebar promoted trend whose icon/link attributes change.
    return el.tagName === 'LI' && /(^|\n)\s*Promoted by /i.test(el.innerText || '');
  }

  function collectPromotedTrends() {
    const items = new Set();

    // Old frontend.
    for (const trend of document.querySelectorAll('[data-testid="trend"]')) {
      if (isPromotedTrend(trend)) items.add(trend);
    }

    // New frontend: the sidebar promoted entry carries a promoted icon and/or
    // a data-href with src=promoted_trend_click.
    for (const icon of document.querySelectorAll('[data-icon="icon-promoted-square-fill"]')) {
      if (icon.closest('article')) continue;
      const item = icon.closest('li') || icon.closest('[role="link"]');
      if (item) items.add(item);
    }
    for (const link of document.querySelectorAll('[data-href*="promoted_trend_click"]')) {
      if (link.closest('article')) continue;
      const item = link.closest('li') || link;
      items.add(item);
    }

    // Last-resort text fallback, scoped to sidebar regions and outside posts.
    for (const el of document.querySelectorAll('aside span, aside div, [role="complementary"] span, [role="complementary"] div')) {
      if (el.children.length > 0) continue;
      if (!/^promoted by /i.test(normalize(el.textContent))) continue;
      if (el.closest('article')) continue;
      const item = el.closest('li') || el.closest('[role="link"]');
      if (item) items.add(item);
    }
    return [...items];
  }

  // --- Hiding ---

  function hideTargetsForArticle(article) {
    const targets = new Set();

    // Old frontend containers.
    const cell = article.closest('[data-testid="cellInnerDiv"]');
    if (cell && cell.querySelectorAll('article[data-testid="tweet"]').length === 1) {
      targets.add(cell);
    }
    const wrapper = article.closest('[data-testid="placementTracking"]');
    if (wrapper && wrapper !== article) targets.add(wrapper);

    // New frontend: virtualized <li> containing one top-level post, plus the
    // role="article" wrapper. Active mode usually removes ads before render;
    // this is the DOM fallback for Passive mode and unexpected layouts.
    const li = article.closest('li');
    if (li) {
      const topLevel = [...li.querySelectorAll('article')].filter(isCandidateArticle);
      if (topLevel.length === 1) targets.add(li);
    }
    if (article.parentElement && article.parentElement.getAttribute('role') === 'article') {
      targets.add(article.parentElement);
    }

    targets.add(article);
    return targets;
  }

  function hideTargetsForTrend(trend) {
    return new Set([trend]);
  }

  function pauseVideos(article) {
    for (const video of article.querySelectorAll('video')) {
      try { video.pause(); } catch {}
    }
  }

  // --- Counter storage ---

  function queueCount(amount = 1) {
    const n = Number(amount) || 0;
    if (n <= 0) return;
    pendingCount += n;
    if (!hasStorage || flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = 0;
      flushCount();
    }, 350);
  }

  async function flushCount() {
    if (!hasStorage || flushBusy || pendingCount === 0) return;
    flushBusy = true;
    const amount = pendingCount;
    pendingCount = 0;
    try {
      const current = await chrome.storage.local.get('blockedCount');
      const base = Number(current && current.blockedCount) || 0;
      await chrome.storage.local.set({ blockedCount: base + amount });
    } catch {
      pendingCount += amount;
    } finally {
      flushBusy = false;
      if (pendingCount > 0 && !flushTimer) {
        flushTimer = setTimeout(() => { flushTimer = 0; flushCount(); }, 1000);
      }
    }
  }

  // --- Mode wiring / sweeps ---

  function applyMode() {
    try {
      if (document.documentElement) {
        // Drives the MAIN-world response filter (Active only). Off and Passive
        // both leave timeline responses untouched.
        document.documentElement.setAttribute(MODE_ATTR, enabled ? mode : 'off');
      }
    } catch {}
  }

  function syncFilteredCount() {
    try {
      const de = document.documentElement;
      if (!de) return;
      const total = parseInt(de.getAttribute(FILTERED_ATTR) || '0', 10) || 0;
      if (total > lastFilteredTotal) {
        const delta = total - lastFilteredTotal;
        lastFilteredTotal = total;
        pageFiltered += delta;
        queueCount(delta);
      } else if (total < lastFilteredTotal) {
        lastFilteredTotal = total;
      }
    } catch {}
  }

  function sweep() {
    if (!initialized) return;
    syncFilteredCount();
    const desired = new Set();

    if (enabled) {
      for (const article of allCandidateArticles()) {
        if (!isPromotedArticle(article)) continue;
        for (const target of hideTargetsForArticle(article)) desired.add(target);
        if (!countedArticles.has(article)) {
          countedArticles.add(article);
          queueCount();
          pauseVideos(article);
        }
      }
      for (const trend of collectPromotedTrends()) {
        for (const target of hideTargetsForTrend(trend)) desired.add(target);
        if (!countedTrends.has(trend)) {
          countedTrends.add(trend);
          queueCount();
        }
      }
    }

    for (const target of desired) {
      if (!target.classList.contains(HIDDEN_CLASS)) target.classList.add(HIDDEN_CLASS);
    }
    for (const target of hiddenTargets) {
      if (!desired.has(target)) target.classList.remove(HIDDEN_CLASS);
    }
    hiddenTargets = desired;
  }

  function scheduleSweep() {
    if (sweepTimer) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = 0;
      sweep();
    }, SWEEP_DELAY_MS);
  }

  function getState() {
    let adArticles = 0;
    for (const article of allCandidateArticles()) {
      if (isPromotedArticle(article)) adArticles += 1;
    }
    let hiddenArticles = 0;
    let hiddenTrends = 0;
    for (const el of hiddenTargets) {
      if (el.tagName === 'ARTICLE' && isCandidateArticle(el)) hiddenArticles += 1;
      else if (isTrendTarget(el)) hiddenTrends += 1;
    }
    return {
      enabled,
      mode,
      hiddenTargets: hiddenTargets.size,
      adArticles,
      hiddenArticles,
      hiddenTrends,
      pageFiltered,
      pageBlocked: hiddenArticles + hiddenTrends + pageFiltered,
      pendingCount
    };
  }

  // Debug/testing surface. In a content script this lives in the isolated
  // world, so page scripts cannot see or call it.
  Object.defineProperty(globalThis, NS_KEY, {
    value: {
      initialized: true,
      sweep,
      getState,
      isPromotedArticle,
      isPromotedTrend,
      isTrendTarget,
      hasAdLabelInHeader,
      isPromotedWrapper,
      hasNewAdBadge,
      isCandidateArticle,
      collectPromotedTrends
    },
    configurable: true,
    writable: false
  });

  initialized = true;

  new MutationObserver(scheduleSweep).observe(document, { childList: true, subtree: true });

  // X uses a virtualized, SPA timeline; also sweep on scroll and at a low
  // interval to catch late label/media updates and route transitions.
  document.addEventListener('scroll', scheduleSweep, { capture: true, passive: true });
  window.addEventListener('popstate', scheduleSweep);
  window.addEventListener('hashchange', scheduleSweep);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSweep(); });
  setInterval(scheduleSweep, SWEEP_INTERVAL_MS);

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message && message.type === 'xadblock:getPageState') {
        const state = getState();
        sendResponse({
          ok: true,
          enabled: state.enabled,
          mode: state.mode,
          hiddenArticles: state.hiddenArticles,
          hiddenTrends: state.hiddenTrends,
          pageFiltered: state.pageFiltered,
          pageBlocked: state.pageBlocked
        });
      }
    });
  }

  if (hasStorage) {
    chrome.storage.local.get({ enabled: true, mode: 'active' }).then((settings) => {
      enabled = settings.enabled !== false;
      mode = settings.mode === 'passive' ? 'passive' : 'active';
      applyMode();
      scheduleSweep();
    }).catch(() => {
      applyMode();
    });

    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (!changes.enabled && !changes.mode) return;
        if (changes.enabled) enabled = changes.enabled.newValue !== false;
        if (changes.mode) mode = changes.mode.newValue === 'passive' ? 'passive' : 'active';
        applyMode();
        scheduleSweep();
      });
    }
  } else {
    applyMode();
  }

  scheduleSweep();
})();
