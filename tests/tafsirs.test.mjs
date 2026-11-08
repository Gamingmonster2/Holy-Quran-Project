import {
  CACHE_KEYS, SURAH_COUNT, TAFSIRS, buildTafsirUrl, createTafsirs, getTafsir, normalizeTafsir,
} from '../src/data/tafsirs.js';
import { createCache } from '../src/data/cache.js';
import { assertDeepEqual, assertEqual, assertIncludes, assertTrue, test, fakeFetch } from './harness.mjs';

const SURAH_112 = [
  { surah: 112, ayah: 1, text: 'قل هو الله أحد' },
  { surah: 112, ayah: 2, text: 'الله الصمد' },
];

async function makeTafsirs(fetchImpl) {
  return createTafsirs({
    fetchImpl,
    baseUrl: 'https://test.local/tafsir',
    cache: await createCache({ preferMemory: true }),
  });
}

/** Serves one ayah for every surah, so a full download can be exercised. */
function fullCatalogFetch(options = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    const match = /(\d+)\.json$/.exec(String(url));
    const surah = match ? Number(match[1]) : 0;
    if (options.failOn && options.failOn.includes(surah)) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => [{ surah, ayah: 1, text: `تفسير ${surah}` }] };
  };
  impl.calls = calls;
  return impl;
}

test('every curated tafsir has a unique id and a name', () => {
  assertTrue(TAFSIRS.length >= 8, `expected a good selection, found ${TAFSIRS.length}`);
  assertEqual(new Set(TAFSIRS.map((tafsir) => tafsir.id)).size, TAFSIRS.length);
  for (const tafsir of TAFSIRS) {
    assertTrue(Boolean(tafsir.name), `${tafsir.id} has no name`);
    assertTrue(Boolean(tafsir.note), `${tafsir.id} has no note`);
    assertTrue(tafsir.id.length > 3, `${tafsir.id} is not a plausible edition id`);
  }
  // The catalog names most Arabic editions `ar-…`; a few use their own style.
  const arPrefixed = TAFSIRS.filter((tafsir) => tafsir.id.startsWith('ar-'));
  assertTrue(arPrefixed.length >= 10, `expected most editions to be Arabic, found ${arPrefixed.length}`);
  assertEqual(getTafsir('ar-tafsir-muyassar').name, 'التفسير الميسر');
  assertEqual(getTafsir('nope'), null);
});

test('tafsir urls follow the static catalog layout', () => {
  assertEqual(buildTafsirUrl('ar-tafsir-muyassar', 112), 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-tafsir-muyassar/112.json');
  assertIncludes(buildTafsirUrl('ar-tafsir-ibn-kathir', 2, { baseUrl: 'https://mirror.local/t' }), 'https://mirror.local/t/ar-tafsir-ibn-kathir/2.json');
});

test('normalizeTafsir sorts by ayah and drops malformed rows', () => {
  assertDeepEqual(normalizeTafsir(SURAH_112).map((verse) => verse.ayah), [1, 2]);
  assertEqual(normalizeTafsir([{ ayah: 0, text: 'x' }, { ayah: 1 }, null]).length, 0);
  assertEqual(normalizeTafsir(null).length, 0);
});

test('a surah is fetched once and then served from the cache', async () => {
  const fetchImpl = fakeFetch({ '/ar-tafsir-muyassar/112.json': SURAH_112 });
  const tafsirs = await makeTafsirs(fetchImpl);
  const first = await tafsirs.getSurah('ar-tafsir-muyassar', 112);
  const second = await tafsirs.getSurah('ar-tafsir-muyassar', 112);
  assertEqual(first.length, 2);
  assertEqual(second.length, 2);
  assertEqual(fetchImpl.calls.length, 1);
});

test('hasSurah reports what is already stored locally', async () => {
  const fetchImpl = fakeFetch({ '/ar-tafsir-muyassar/112.json': SURAH_112 });
  const tafsirs = await makeTafsirs(fetchImpl);
  assertEqual(await tafsirs.hasSurah('ar-tafsir-muyassar', 112), false);
  await tafsirs.getSurah('ar-tafsir-muyassar', 112);
  assertEqual(await tafsirs.hasSurah('ar-tafsir-muyassar', 112), true);
});

test('status starts empty and becomes downloaded after a full run', async () => {
  const tafsirs = await makeTafsirs(fullCatalogFetch());
  const before = await tafsirs.status('ar-tafsir-muyassar');
  assertEqual(before.downloaded, false);
  assertEqual(before.total, SURAH_COUNT);

  const result = await tafsirs.download('ar-tafsir-muyassar');
  assertEqual(result.downloaded, true);
  assertEqual(result.surahs, SURAH_COUNT);
  assertDeepEqual(result.failed, []);

  const after = await tafsirs.status('ar-tafsir-muyassar');
  assertEqual(after.downloaded, true);
  assertEqual(after.surahs, SURAH_COUNT);
});

test('a download reports progress for every surah', async () => {
  const tafsirs = await makeTafsirs(fullCatalogFetch());
  const seen = [];
  await tafsirs.download('ar-tafsir-muyassar', { onProgress: ({ done, total }) => seen.push(`${done}/${total}`) });
  assertEqual(seen.length, SURAH_COUNT);
  assertEqual(seen[0], `1/${SURAH_COUNT}`);
  assertEqual(seen[seen.length - 1], `${SURAH_COUNT}/${SURAH_COUNT}`);
});

test('a partially failed download is recorded as incomplete, not complete', async () => {
  const tafsirs = await makeTafsirs(fullCatalogFetch({ failOn: [7, 9] }));
  const result = await tafsirs.download('ar-tafsir-muyassar');
  assertEqual(result.downloaded, false);
  assertDeepEqual(result.failed, [7, 9]);

  const status = await tafsirs.status('ar-tafsir-muyassar');
  assertEqual(status.downloaded, false, 'a failed surah must not be reported as fully downloaded');
  assertEqual(status.surahs, SURAH_COUNT - 2);
});

test('downloading again skips what is already stored', async () => {
  const fetchImpl = fullCatalogFetch();
  const tafsirs = await makeTafsirs(fetchImpl);
  await tafsirs.download('ar-tafsir-muyassar');
  assertEqual(fetchImpl.calls.length, SURAH_COUNT);

  await tafsirs.download('ar-tafsir-muyassar');
  assertEqual(fetchImpl.calls.length, SURAH_COUNT, 'the second run must not refetch');
});

test('removing a tafsir clears its surahs and its flag', async () => {
  const tafsirs = await makeTafsirs(fullCatalogFetch());
  await tafsirs.download('ar-tafsir-muyassar');
  assertEqual(await tafsirs.hasSurah('ar-tafsir-muyassar', 1), true);

  await tafsirs.remove('ar-tafsir-muyassar');
  assertEqual(await tafsirs.hasSurah('ar-tafsir-muyassar', 1), false);
  assertEqual((await tafsirs.status('ar-tafsir-muyassar')).downloaded, false);
});

test('statusAll covers every curated tafsir', async () => {
  const tafsirs = await makeTafsirs(fakeFetch({}));
  const statuses = await tafsirs.statusAll();
  assertEqual(statuses.length, TAFSIRS.length);
  assertTrue(statuses.every((status) => status.downloaded === false));
});

test('cache keys are edition and surah specific', () => {
  assertEqual(CACHE_KEYS.surah('ar-tafsir-muyassar', 2), 'tafsir:ar-tafsir-muyassar:2:v1');
  assertEqual(CACHE_KEYS.flag('ar-tafsir-muyassar'), 'tafsir-download:ar-tafsir-muyassar:v1');
});
