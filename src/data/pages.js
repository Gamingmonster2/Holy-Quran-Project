/**
 * Mushaf page images.
 *
 * The verified source (`sufone/medina-mushaf` via jsDelivr) serves real
 * `image/png` files, but each page is **~1.9 MB** — on a slow connection a page
 * can take many seconds. Loading them with a plain `<img>` therefore looks like
 * a blank box and feels broken.
 *
 * This module fixes that by:
 *   1. downloading through `fetch` so progress can be reported,
 *   2. caching the blob in IndexedDB, so the second visit is instant and the
 *      mushaf keeps working offline,
 *   3. keeping a bounded LRU cache so storage cannot grow without limit,
 *   4. falling back to a direct `<img>` for mirrors that do not send CORS
 *      headers (an `<img>` does not need them, it just cannot report progress).
 *
 * The pure helpers are unit-tested in tests/pages.test.mjs.
 */
import { createCache } from './cache.js';

/** @param {number} page @param {number} [width] */
const pad3 = (page, width = 3) => String(page).padStart(width, '0');

/**
 * Candidate image URLs, most likely first. The first two are verified working.
 * @type {((page:number) => string)[]}
 */
export const PAGE_MIRRORS = [
  (page) => `https://cdn.jsdelivr.net/gh/sufone/medina-mushaf@master/png-d150/${page}.png`,
  (page) => `https://raw.githubusercontent.com/sufone/medina-mushaf/master/png-d150/${page}.png`,
  (page) => `https://static.qurancdn.com/images/pages/madani/${page}.png`,
  (page) => `https://android.quran.com/data/pages/madani/width_1260/page${pad3(page)}.png`,
];

/** How many pages are kept in IndexedDB (~1.9 MB each). */
export const MAX_CACHED_PAGES = 20;

/**
 * Folder the optional, locally-hosted *optimised* pages live in.
 *
 * `tools/optimize-pages.html` produces `pages/1.webp … pages/604.webp`, roughly
 * ten times smaller than the upstream PNGs. Drop that folder in the project root
 * and it is used automatically: `pages/1.webp` is probed once per session and,
 * when present, becomes the first (same-origin, no third-party) source. Without
 * it nothing changes.
 */
export const LOCAL_PAGE_BASE = './pages';

/** @type {boolean|undefined} memoised probe result */
let localPagesProbe;

/**
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<boolean>}
 */
export async function hasLocalPages(fetchImpl) {
  if (localPagesProbe !== undefined) return localPagesProbe;
  try {
    const response = await fetchImpl(`${LOCAL_PAGE_BASE}/1.webp`, {
      method: 'HEAD',
      mode: 'cors',
      credentials: 'omit',
    });
    localPagesProbe = Boolean(response?.ok);
  } catch {
    localPagesProbe = false;
  }
  return localPagesProbe;
}

/** Forget the memoised probe (used by tests). */
export function resetLocalPagesProbe() {
  localPagesProbe = undefined;
}

const BLOB_KEY = (page) => `page-image:${page}:v1`;
const INDEX_KEY = 'page-image-index:v1';

/**
 * @param {number} page
 * @param {string} [customBase] e.g. "https://my.mirror/pages"
 * @param {string} [localBase] optimised same-origin folder, when detected
 */
export function pageImageCandidates(page, customBase, localBase) {
  const list = [];
  if (customBase) list.push(`${customBase.replace(/\/+$/, '')}/${page}.png`);
  if (localBase) list.push(`${localBase.replace(/\/+$/, '')}/${page}.webp`);
  list.push(...PAGE_MIRRORS.map((build) => build(page)));
  return list;
}

/** @param {number} page */
export function pageCacheKey(page) {
  return BLOB_KEY(page);
}

/** @param {number} bytes */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} م.ب`;
  return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
}

/**
 * Trim an index of cached pages down to `max` entries, newest first.
 * Pure: returns the entries to keep and the ones to drop.
 * @param {{page:number, at:number, bytes:number}[]} index
 * @param {number} max
 */
export function pruneIndex(index, max = MAX_CACHED_PAGES) {
  const sorted = [...index].sort((a, b) => b.at - a.at);
  return { keep: sorted.slice(0, max), drop: sorted.slice(max) };
}

/**
 * Download one page with progress.
 * @param {string} url
 * @param {(received:number, total:number) => void} [onProgress]
 * @param {AbortSignal} [signal]
 * @returns {Promise<Blob>}
 */
async function fetchWithProgress(fetchImpl, url, onProgress, signal) {
  const response = await fetchImpl(url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers?.get?.('content-type') ?? '';
  if (type && !type.startsWith('image/')) throw new Error(`not an image (${type})`);

  const total = Number(response.headers?.get?.('content-length')) || 0;
  if (!response.body?.getReader) {
    const blob = await response.blob();
    onProgress?.(blob.size, blob.size);
    return blob;
  }

  const reader = response.body.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let received = 0;
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(received, total);
  }
  return new Blob(chunks, { type: 'image/png' });
}

/**
 * @param {{fetchImpl?: typeof fetch, cache?: any,
 *   maxCachedPages?: number}} [options]
 */
export function createPageImages(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const maxCachedPages = options.maxCachedPages ?? MAX_CACHED_PAGES;
  /**
   * How to find the optimised pages: `undefined` = probe automatically,
   * `null` = never, a string = use that folder.
   * @type {string|null|undefined}
   */
  const defaultLocalBase = options.localBase;
  /** @type {Promise<any>} */
  let cachePromise = options.cache ? Promise.resolve(options.cache) : createCache();
  /** @type {Map<number, string>} page → object URL created this session */
  const objectUrls = new Map();

  const getCache = () => cachePromise;

  /** @returns {Promise<{page:number, at:number, bytes:number}[]>} */
  async function readIndex() {
    const cache = await getCache();
    const value = await cache.get(INDEX_KEY);
    return Array.isArray(value) ? value : [];
  }

  /** @param {number} page @param {number} bytes */
  async function touchIndex(page, bytes) {
    const cache = await getCache();
    const index = (await readIndex()).filter((entry) => entry.page !== page);
    index.push({ page, at: Date.now(), bytes });
    const { keep, drop } = pruneIndex(index, maxCachedPages);
    for (const entry of drop) {
      // eslint-disable-next-line no-await-in-loop
      await cache.delete(BLOB_KEY(entry.page));
    }
    await cache.set(INDEX_KEY, keep);
    return keep;
  }

  return {
    async setCache(next) {
      cachePromise = Promise.resolve(next);
    },

    /** Cached bytes for a page, or `null`. */
    async peek(page) {
      const cache = await getCache();
      const blob = await cache.get(BLOB_KEY(page));
      return blob instanceof Blob ? blob : null;
    },

    /**
     * Load a page, preferring the local cache.
     *
     * @param {number} page
     * @param {{customBase?:string, onProgress?:(state:{received:number,total:number,source:string}) => void,
     *   signal?:AbortSignal}} [loadOptions]
     * @returns {Promise<{url:string, source:string, bytes:number, cached:boolean, direct:boolean}>}
     */
    async load(page, loadOptions = {}) {
      // 1. already downloaded before → instant.
      const cached = await this.peek(page);
      if (cached) {
        const url = URL.createObjectURL(cached);
        objectUrls.set(page, url);
        await touchIndex(page, cached.size);
        return { url, source: 'cache', bytes: cached.size, cached: true, direct: false };
      }

      // 1b. is an optimised, same-origin copy available? (probed once)
      const requestedLocal = loadOptions.localBase !== undefined ? loadOptions.localBase : defaultLocalBase;
      let localBase = '';
      if (requestedLocal === null) localBase = '';
      else if (typeof requestedLocal === 'string') localBase = requestedLocal;
      else localBase = (await hasLocalPages(fetchImpl)) ? LOCAL_PAGE_BASE : '';

      const candidates = pageImageCandidates(page, loadOptions.customBase, localBase);

      // 2. try to download with progress (only mirrors that allow CORS).
      for (const url of candidates.slice(0, 2)) {
        try {
          const blob = await fetchWithProgress(
            fetchImpl,
            url,
            (received, total) => loadOptions.onProgress?.({ received, total, source: url }),
            loadOptions.signal,
          );
          if (!blob.size) throw new Error('empty image');
          const cache = await getCache();
          await cache.set(BLOB_KEY(page), blob);
          await touchIndex(page, blob.size);
          const objectUrl = URL.createObjectURL(blob);
          objectUrls.set(page, objectUrl);
          return { url: objectUrl, source: url, bytes: blob.size, cached: false, direct: false };
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          // Network/CORS failure: try the next mirror.
        }
      }

      // 3. last resort: hand the URL to an <img>, which needs no CORS headers.
      return { url: candidates[0], source: candidates[0], bytes: 0, cached: false, direct: true };
    },

    /** Start downloading a neighbouring page in the background. */
    async prefetch(page, prefetchOptions = {}) {
      if (await this.peek(page)) return false;
      try {
        await this.load(page, prefetchOptions);
        return true;
      } catch {
        return false;
      }
    },

    /** How many pages and how much space the cache uses. */
    async stats() {
      const index = await readIndex();
      return {
        pages: index.length,
        bytes: index.reduce((sum, entry) => sum + (entry.bytes ?? 0), 0),
        limit: maxCachedPages,
        pageNumbers: index.map((entry) => entry.page).sort((a, b) => a - b),
      };
    },

    async clear() {
      const cache = await getCache();
      for (const entry of await readIndex()) await cache.delete(BLOB_KEY(entry.page));
      await cache.set(INDEX_KEY, []);
      for (const url of objectUrls.values()) URL.revokeObjectURL(url);
      objectUrls.clear();
    },
  };
}
