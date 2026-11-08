import {
  MAX_RATE, MEMORIZATION_RATE, MIN_RATE, RECITERS, STYLE_LABELS,
  buildAyahUrl, clampRate, getReciter, getReciterRate, isTeachingReciter,
  nextAction, nextAyah, padNumber, previousAyah, resolveRate,
} from '../src/data/audio.js';
import { assertDeepEqual, assertEqual, assertIncludes, assertTrue, test } from './harness.mjs';

test('ayah numbers are zero-padded to three digits', () => {
  assertEqual(padNumber(1), '001');
  assertEqual(padNumber(114), '114');
  assertEqual(padNumber(6), '006');
});

test('the ayah audio url follows the everyayah layout', () => {
  assertEqual(buildAyahUrl('alafasy', 1, 1), 'https://everyayah.com/data/Alafasy_128kbps/001001.mp3');
  assertEqual(buildAyahUrl('husary', 114, 6), 'https://everyayah.com/data/Husary_128kbps/114006.mp3');
  assertIncludes(
    buildAyahUrl('alafasy', 2, 255, { baseUrl: 'https://mirror.local' }),
    'https://mirror.local/Alafasy_128kbps/002255.mp3',
  );
});

test('the corrected reciter folders are the ones everyayah actually serves', () => {
  // These three were wrong before (Sudais_…, Shuraym_…, Alajamy_…) and produced
  // silent 404s; pin the real folder names so the bug cannot come back.
  assertEqual(getReciter('sudais').folder, 'Abdurrahmaan_As-Sudais_192kbps');
  assertEqual(getReciter('shuraym').folder, 'Saood_ash-Shuraym_128kbps');
  assertEqual(getReciter('ajamy').folder, 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net');
});

test('every reciter has a usable folder, id, name and a sane speed', () => {
  for (const reciter of RECITERS) {
    assertTrue(Boolean(reciter.folder), `${reciter.id} has no folder`);
    assertTrue(Boolean(reciter.name), `${reciter.id} has no Arabic name`);
    assertTrue(reciter.defaultRate >= MIN_RATE && reciter.defaultRate <= MAX_RATE, `${reciter.id} has an odd rate`);
    assertIncludes(buildAyahUrl(reciter.id, 1, 1), `/${reciter.folder}/`);
  }
  assertEqual(getReciter('does-not-exist').id, RECITERS[0].id);
  assertEqual(new Set(RECITERS.map((reciter) => reciter.id)).size, RECITERS.length, 'ids must be unique');
  assertEqual(new Set(RECITERS.map((reciter) => reciter.folder)).size, RECITERS.length, 'folders must be unique');
});

test('the list offers a broad selection of famous reciters plus memorisation ones', () => {
  assertTrue(RECITERS.length >= 15, `expected a wide selection, found ${RECITERS.length}`);
  const teaching = RECITERS.filter((reciter) => reciter.teaching);
  assertTrue(teaching.length >= 1, 'at least one memorisation (المصحف المعلّم) reciter is required');
  for (const reciter of teaching) {
    assertEqual(reciter.style, 'muallim');
    assertTrue(reciter.defaultRate < 1, 'a teaching recitation must default to a slower speed');
  }
  for (const style of Object.keys(STYLE_LABELS)) {
    assertTrue(RECITERS.some((reciter) => reciter.style === style), `no reciter for style ${style}`);
  }
});

test('each reciter carries the speed that suits its recitation', () => {
  assertEqual(getReciterRate('sudais'), 1.05);
  assertEqual(getReciterRate('husary-muallim'), 0.75);
  assertTrue(isTeachingReciter('husary-muallim'));
  assertTrue(isTeachingReciter('minshawi-muallim'));
  assertTrue(!isTeachingReciter('alafasy'));
});

test('rate resolution: auto follows the reciter, manual pins, memorisation slows down', () => {
  assertEqual(resolveRate({ rateMode: 'auto' }, 'sudais'), 1.05);
  assertEqual(resolveRate({ rateMode: 'auto' }, 'husary'), 1);
  assertEqual(resolveRate({ rateMode: 'manual', playbackRate: 1.25 }, 'husary'), 1.25);
  // Manual wins even in memorisation mode — an explicit choice beats a preset.
  assertEqual(resolveRate({ rateMode: 'manual', playbackRate: 1.25, memorizationMode: true }, 'husary'), 1.25);
  assertEqual(resolveRate({ rateMode: 'auto', memorizationMode: true }, 'sudais'), MEMORIZATION_RATE);
});

test('changing the reciter therefore changes the playback speed', () => {
  const settings = { rateMode: 'auto' };
  const speeds = RECITERS.map((reciter) => resolveRate(settings, reciter.id));
  assertTrue(new Set(speeds).size > 1, 'the reciter list must not all share one speed');
});

test('rates are clamped to a sane range and bad input falls back to 1', () => {
  assertEqual(clampRate(9), MAX_RATE);
  assertEqual(clampRate(0.1), MIN_RATE);
  assertEqual(clampRate('nonsense'), 1);
  assertEqual(clampRate(1.234), 1.23);
});

test('playback advances to the next ayah within the surah', () => {
  assertDeepEqual(nextAyah({ surah: 2, ayah: 1 }), { surah: 2, ayah: 2 });
});

test('playback stops at the end of a surah unless repeat-all is set', () => {
  assertEqual(nextAyah({ surah: 1, ayah: 7 }), null);
  assertDeepEqual(nextAyah({ surah: 1, ayah: 7 }, { repeat: 'all' }), { surah: 2, ayah: 1 });
  assertDeepEqual(nextAyah({ surah: 114, ayah: 6 }, { repeat: 'all' }), { surah: 1, ayah: 1 });
});

test('repeat-one replays the same ayah forever', () => {
  assertDeepEqual(nextAyah({ surah: 1, ayah: 7 }, { repeat: 'one' }), { surah: 1, ayah: 7 });
  assertDeepEqual(nextAyah({ surah: 5, ayah: 3 }, { repeat: 'one' }), { surah: 5, ayah: 3 });
});

test('stepping backwards crosses surah boundaries', () => {
  assertDeepEqual(previousAyah({ surah: 2, ayah: 2 }), { surah: 2, ayah: 1 });
  assertDeepEqual(previousAyah({ surah: 2, ayah: 1 }), { surah: 1, ayah: 7 });
  assertDeepEqual(previousAyah({ surah: 1, ayah: 1 }), { surah: 1, ayah: 1 });
});

test('an invalid position is refused instead of producing a broken url', () => {
  assertEqual(nextAyah({ surah: 200, ayah: 1 }), null);
});

// ------------------------------------------------------------- memorisation

test('memorisation mode repeats the same ayah until the count is reached', () => {
  const state = { memorization: true, repeatCount: 3, repeatIndex: 1, surah: 2, ayah: 1 };
  assertDeepEqual(nextAction(state), { action: 'repeat' });
  assertDeepEqual(nextAction({ ...state, repeatIndex: 2 }), { action: 'repeat' });
});

test('after the last repetition it moves on to the next ayah', () => {
  const state = { memorization: true, repeatCount: 3, repeatIndex: 3, surah: 2, ayah: 1 };
  assertDeepEqual(nextAction(state), { action: 'advance' });
});

test('without memorisation an ayah is never repeated', () => {
  const state = { memorization: false, repeatCount: 3, repeatIndex: 1, surah: 2, ayah: 1 };
  assertDeepEqual(nextAction(state), { action: 'advance' });
});

test('the last ayah of the last surah stops unless the surah repeat is on', () => {
  const base = { memorization: false, repeatCount: 1, repeatIndex: 1, surah: 114, ayah: 6 };
  assertDeepEqual(nextAction(base), { action: 'stop' });
  assertDeepEqual(nextAction({ ...base, surahRepeat: true }), { action: 'advance' });
});
