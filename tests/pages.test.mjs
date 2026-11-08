import {
  MAX_CACHED_PAGES, createPageImages, formatBytes, pageCacheKey, pageImageCandidates, pruneIndex,
} from '../src/data/pages.js';
import { createCache } from '../src/data/cache.js';
import { assertDeepEqual, assertEqual, assertIncludes, assertTrue, test, fakeFetch } from './harness.mjs';

/**
 * A `fetch` stub that returns a fake image response. `body` is null so the
 * loader takes its "no streaming" path, which is what a test can observe.
 */
function fakeImageFetch(bytes = 2048, type = 'image/png') {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: {
        get: (name) =>
          name === 'content-type' ? type : name === 'content-length' ? String(bytes) : null,
      },
      body: null,
      blob: async () => new Blob([new Uint8Array(bytes)], { type }),
    };
  };
  impl.calls = calls;
  return impl;
}

async function makePages(fetchImpl, options = {}) {
  const pages = createPageImages({
    fetchImpl,
    cache: await createCache({ preferMemory: true }),
    ...options,
  });
  return pages;
}

test('page image candidates put a custom mirror first and keep the defaults', () => {
  const plain = pageImageCandidates(7);
  assertTrue(plain.length >= 4);
  assertTrue(plain.some((url) => url.endsWith('/7.png')));
  assertIncludes(plain[0], 'jsdelivr.net/gh/sufone/medina-mushaf');

  const custom = pageImageCandidates(7, 'https://mirror.local/pages/');
  assertEqual(custom[0], 'https://mirror.local/pages/7.png');
  assertEqual(custom.length, plain.length + 1);
});

test('cache keys are page specific', () => {
  assertEqual(pageCacheKey(1), 'page-image:1:v1');
  assertEqual(pageCacheKey(604), 'page-image:604:v1');
});

test('byte sizes render in Arabic-friendly units', () => {
  assertEqual(formatBytes(1862185), '1.8 م.ب');
  assertEqual(formatBytes(0), '0');
  assertEqual(formatBytes(2048), '2 ك.ب');
});

test('the LRU index keeps the newest pages and reports what to drop', () => {
  const index = [
    { page: 1, at: 100, bytes: 10 },
    { page: 2, at: 300, bytes: 10 },
    { page: 3, at: 200, bytes: 10 },
  ];
  const { keep, drop } = pruneIndex(index, 2);
  assertDeepEqual(keep.map((entry) => entry.page), [2, 3]);
  assertDeepEqual(drop.map((entry) => entry.page), [1]);
  assertEqual(pruneIndex(index, MAX_CACHED_PAGES).drop.length, 0);
});

test('a page is downloaded once, then served from the local cache', async () => {
  const fetchImpl = fakeImageFetch(4096);
  const pages = await makePages(fetchImpl);

  const first = await pages.load(3);
  assertEqual(first.cached, false);
  assertEqual(first.direct, false);
  assertEqual(first.bytes, 4096);
  assertEqual(fetchImpl.calls.length, 1);

  const second = await pages.load(3);
  assertEqual(second.cached, true);
  assertEqual(fetchImpl.calls.length, 1, 'the second load must not touch the network');
  assertTrue(second.url.startsWith('blob:'));
});

test('load reports download progress', async () => {
  const pages = await makePages(fakeImageFetch(1024));
  const seen = [];
  await pages.load(5, { onProgress: (state) => seen.push(state) });
  assertTrue(seen.length >= 1);
  assertEqual(seen[seen.length - 1].received, 1024);
});

test('an image response with the wrong content type is rejected so the next mirror is tried', async () => {
  const fetchImpl = fakeImageFetch(64, 'text/html');
  const pages = await makePages(fetchImpl);
  const result = await pages.load(9);
  assertEqual(result.direct, true, 'falling back to a direct <img> for the remaining mirrors');
  assertEqual(fetchImpl.calls.length, 2, 'both CORS-capable mirrors were attempted');
});

test('when every download fails the loader hands the first url to an <img>', async () => {
  const pages = await makePages(fakeFetch({}, { failOn: ['sufone'] }));
  const result = await pages.load(11);
  assertEqual(result.direct, true);
  assertTrue(result.url.endsWith('/11.png'));
});

test('stats and clear describe and empty the local page cache', async () => {
  const pages = await makePages(fakeImageFetch(2048));
  await pages.load(1);
  await pages.load(2);

  const stats = await pages.stats();
  assertEqual(stats.pages, 2);
  assertEqual(stats.bytes, 4096);
  assertDeepEqual(stats.pageNumbers, [1, 2]);
  assertEqual(stats.limit, MAX_CACHED_PAGES);

  await pages.clear();
  assertEqual((await pages.stats()).pages, 0);
  assertEqual(await pages.peek(1), null);
});

test('prefetch fills the cache in the background', async () => {
  const pages = await makePages(fakeImageFetch(512));
  assertEqual(await pages.prefetch(4), true);
  assertTrue((await pages.peek(4)) instanceof Blob);
});
