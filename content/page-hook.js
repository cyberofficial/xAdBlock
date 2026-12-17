/* xAdBlock active-mode response filter (MAIN world).
 *
 * X embeds promoted posts in GraphQL timeline responses (HomeTimeline,
 * TweetDetail, ...) as entries with a promoted entry_id/entryId and a
 * promotedMetadata payload. In Active mode this hook strips those entries
 * from XMLHttpRequest/fetch responses before X's client code reads them, so
 * promoted posts never render and their media/tracking never load.
 * In Passive and Off modes, responses pass through untouched.
 *
 * X frontends:
 *   - Old: https://x.com/i/api/graphql/<hash>/<Operation> (XHR)
 *   - New (2026-12-20): https://api.x.com/graphql/<hash>/<Operation> (fetch),
 *     with snake_case entry_id on timeline entries.
 *
 * The isolated content script controls this hook through the
 * data-xadblock-mode attribute on <html> and reads data-xadblock-filtered for
 * the popup's blocked counter.
 */
(() => {
  'use strict';

  if (window.__xadblockPageHook) return;
  window.__xadblockPageHook = true;

  const MODE_ATTR = 'data-xadblock-mode';
  const FILTERED_ATTR = 'data-xadblock-filtered';
  const PROMO_MARK_RE = /promotedMetadata|promoted_metadata|promotedTrend|promoted_trend|"promoted-/;
  const PROMO_KEYS = new Set(['promotedMetadata', 'promoted_metadata', 'promotedTrend', 'promoted_trend']);

  function isXHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'x.com' || host === 'twitter.com' ||
      host.endsWith('.x.com') || host.endsWith('.twitter.com');
  }

  function isGraphQLUrl(url) {
    if (typeof url !== 'string' || !url) return false;
    try {
      const parsed = new URL(url, location.href);
      return isXHost(parsed.hostname) && /(?:^|\/)graphql\//i.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  function isActive() {
    try {
      return !!document.documentElement &&
        document.documentElement.getAttribute(MODE_ATTR) === 'active';
    } catch {
      return false;
    }
  }

  function addFilteredCount(n) {
    if (!n) return;
    try {
      const de = document.documentElement;
      if (!de) return;
      const prev = parseInt(de.getAttribute(FILTERED_ATTR) || '0', 10) || 0;
      de.setAttribute(FILTERED_ATTR, String(prev + n));
    } catch {}
  }

  function containsPromotedMarker(node, depth) {
    if (!node || typeof node !== 'object' || depth > 9) return false;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (containsPromotedMarker(item, depth + 1)) return true;
      }
      return false;
    }
    for (const key of Object.keys(node)) {
      if (PROMO_KEYS.has(key) && node[key]) return true;
    }
    for (const key of Object.keys(node)) {
      const child = node[key];
      if (child && typeof child === 'object' && containsPromotedMarker(child, depth + 1)) return true;
    }
    return false;
  }

  function isPromotedEntry(el) {
    if (!el || typeof el !== 'object' || Array.isArray(el)) return false;
    const entryId = typeof el.entry_id === 'string' ? el.entry_id
      : (typeof el.entryId === 'string' ? el.entryId : '');
    if (entryId && /^promoted[-_]/i.test(entryId)) return true;
    for (const key of PROMO_KEYS) {
      if (el[key]) return true;
    }
    if (entryId || el.itemContent || el.item_content || el.content) {
      return containsPromotedMarker(el, 0);
    }
    return false;
  }

  function filterNode(node, state) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        if (isPromotedEntry(node[i])) {
          node.splice(i, 1);
          state.removed += 1;
        } else {
          filterNode(node[i], state);
        }
      }
      return;
    }
    for (const key of Object.keys(node)) filterNode(node[key], state);
  }

  function filterResponseText(url, raw) {
    if (!raw || !isGraphQLUrl(url)) return raw;
    if (!isActive()) return raw;
    if (!PROMO_MARK_RE.test(raw)) return raw;
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      return raw;
    }
    const state = { removed: 0 };
    filterNode(json, state);
    if (!state.removed) return raw;
    let output;
    try {
      output = JSON.stringify(json);
    } catch {
      return raw;
    }
    addFilteredCount(state.removed);
    return output;
  }

  // XMLHttpRequest: the old X web client reads GraphQL responses through XHR.
  const XHR_PROTO = XMLHttpRequest.prototype;
  const nativeOpen = XHR_PROTO.open;
  const nativeSend = XHR_PROTO.send;
  const responseTextDescriptor = Object.getOwnPropertyDescriptor(XHR_PROTO, 'responseText');
  const responseDescriptor = Object.getOwnPropertyDescriptor(XHR_PROTO, 'response');

  function readRawText(xhr) {
    const rt = xhr.responseType;
    try {
      if (rt === '' || rt === 'text') return responseTextDescriptor.get.call(xhr);
      if (rt === 'json') {
        const value = responseDescriptor.get.call(xhr);
        return value == null ? '' : JSON.stringify(value);
      }
    } catch {
      return null;
    }
    return null;
  }

  XHR_PROTO.open = function(method, url) {
    this.__xadblockUrl = String(url || '');
    return nativeOpen.apply(this, arguments);
  };

  XHR_PROTO.send = function() {
    const xhr = this;
    const url = xhr.__xadblockUrl || '';
    if (isGraphQLUrl(url)) {
      let cachedRaw = null;
      let cachedOut = null;
      const filtered = () => {
        const raw = readRawText(xhr);
        if (raw == null) return null;
        if (raw === cachedRaw) return cachedOut;
        cachedRaw = raw;
        cachedOut = filterResponseText(url, raw);
        return cachedOut;
      };
      try {
        Object.defineProperty(xhr, 'responseText', {
          configurable: true,
          get() {
            const raw = readRawText(xhr);
            if (raw == null) return '';
            if (xhr.readyState !== 4) return raw;
            return filtered();
          }
        });
        Object.defineProperty(xhr, 'response', {
          configurable: true,
          get() {
            const rt = xhr.responseType;
            if (rt === '' || rt === 'text') {
              if (xhr.readyState !== 4) return '';
              return filtered() || '';
            }
            if (rt === 'json') {
              const text = filtered();
              if (text == null) return null;
              try {
                return text ? JSON.parse(text) : null;
              } catch {
                return responseDescriptor.get.call(xhr);
              }
            }
            return responseDescriptor.get.call(xhr);
          }
        });
      } catch {}
    }
    return nativeSend.apply(this, arguments);
  };

  // Fetch: the new X web client reads GraphQL responses through fetch.
  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const promise = nativeFetch.apply(this, arguments);
      if (!isGraphQLUrl(url)) return promise;
      return promise.then(async (response) => {
        if (!isActive()) return response;
        let text;
        try {
          text = await response.clone().text();
        } catch {
          return response;
        }
        const out = filterResponseText(url, text);
        if (out === text) return response;
        try {
          return new Response(out, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        } catch {
          return response;
        }
      });
    };
  }
})();
