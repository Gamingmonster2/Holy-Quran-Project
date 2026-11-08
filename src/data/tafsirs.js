/**
 * Tafsir (Qur'anic exegesis) — web counterpart of the Android app's
 * download-on-demand tafsir flow.
 *
 * Source: the static `spa5k/tafsir_api` catalog on jsDelivr, one JSON file per
 * surah: `/tafsir/{edition}/{surah}.json` returning
 * `[{ surah, ayah, text }]`. Verified working, no key, CORS-enabled.
 *
 * Nothing is downloaded until the reader asks for it: choosing a tafsir in
 * Settings and pressing «تنزيل» stores all 114 surah files in the browser's
 * IndexedDB, after which the tafsir is available offline. A single surah is
 * fetched on demand anyway, so reading works even without the full download.
 *
 * See docs/DATA_SOURCES.md.
 */
import { createCache } from './cache.js';

export const TAFSIR_BASE = 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir';

export const SURAH_COUNT = 114;

/**
 * Curated Arabic tafsirs. Every id was verified against the catalog directory
 * listing; the label is what the reader sees.
 * @type {{id:string, name:string, note:string}[]}
 */
export const TAFSIRS = [
  { id: 'ar-tafsir-muyassar', name: 'التفسير الميسر', note: 'مختصر واضح، مناسب للقراءة اليومية' },
  { id: 'ar-tafsir-al-mukhtasar', name: 'المختصر في التفسير', note: 'صادر عن مركز تفسير' },
  { id: 'ar-tafsir-as-saadi', name: 'تفسير السعدي (تيسير الكريم الرحمن)', note: 'شرح مبسّط للآيات' },
  { id: 'ar-tafsir-al-jalalayn', name: 'تفسير الجلالين', note: 'مختصر مشهور' },
  { id: 'ar-tafsir-ibn-kathir', name: 'تفسير ابن كثير', note: 'بالمأثور، تفصيلي' },
  { id: 'ar-tafsir-al-tabari', name: 'تفسير الطبري (جامع البيان)', note: 'من أوسع التفاسير' },
  { id: 'ar-tafseer-al-qurtubi', name: 'تفسير القرطبي', note: 'فقهي ولغوي' },
  { id: 'ar-tafsir-al-baghawi', name: 'تفسير البغوي (معالم التنزيل)', note: 'بالمأثور' },
  { id: 'ar-tafsir-al-wasit', name: 'التفسير الوسيط', note: 'لمجمع البحوث الإسلامية' },
  { id: 'al-i-rab-al-muyassar', name: 'الإعراب الميسر', note: 'إعراب القرآن' },
  { id: 'tahlil-kalimat-al-qur-an', name: 'تحليل كلمات القرآن', note: 'معاني المفردات' },
  { id: 'ar-tafsir-al-jami-al-wajiz', name: 'الجامع الوجيز', note: 'تفسير موجز' },
];

export const CACHE_KEYS = {
  surah: (edition, surah) => `tafsir:${edition}:${surah}:v1`,
  flag: (edition) => `tafsir-download:${edition}:v1`,
};

/** @param {string} id */
export function getTafsir(id) {
  return TAFSIRS.find((tafsir) => tafsir.id === id) ?? null;
}

/** @param {string} edition @param {number} surah @param {{baseUrl?:string}} [options] */
export function buildTafsirUrl(edition, surah, options = {}) {
  const baseUrl = options.baseUrl ?? TAFSIR_BASE;
  return `${baseUrl}/${encodeURIComponent(edition)}/${surah}.json`;
}

/**
 * Accepts the catalog shape (`[{surah, ayah, text}]`) and sorts by ayah.
 * @param {any} payload
 */
export function normalizeTafsir(payload) {
  const rows = Array.isArray(payload) ? payload : (payload?.tafsir ?? []);
  return rows
    .map((row) => {
      const ayah = Number(row?.ayah);
      const text = row?.text;
      if (!Number.isFinite(ayah) || ayah < 1 || typeof text !== 'string') return null;
      return { ayah, text };
    })
    .filter(Boolean)
    .sort((a, b) => a.ayah - b.ayah);
}

/**
 * @param {{fetchImpl?: typeof fetch, baseUrl?: string, cache?: any, timeoutMs?: number}} [options]
 */
export function createTafsirs(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const baseUrl = options.baseUrl ?? TAFSIR_BASE;
  const timeoutMs = options.timeoutMs ?? 30000;
  /** @type {Promise<any>} */
  let cachePromise = options.cache ? Promise.resolve(options.cache) : createCache();
  /** @type {Map<string, {ayah:number,text:string}[]>} */
  const memory = new Map();

  const getCache = () => cachePromise;

  /** @param {string} url */
  async function request(url) {
    if (typeof fetchImpl !== 'function') throw new Error('fetch is not available in this environment');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error(`request failed (${response.status})`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  const api = {
    async setCache(next) {
      cachePromise = Promise.resolve(next);
      memory.clear();
    },

    list() {
      return TAFSIRS.map((tafsir) => ({ ...tafsir }));
    },

    /**
     * One surah of tafsir. Served from the local store when present (which is
     * what a completed download leaves behind), otherwise fetched once.
     * @param {string} edition
     * @param {number} surah
     */
    async getSurah(edition, surah) {
      const key = `${edition}:${surah}`;
      if (memory.has(key)) return memory.get(key).map((verse) => ({ ...verse }));

      const cache = await getCache();
      const cacheKey = CACHE_KEYS.surah(edition, surah);
      const cached = await cache.get(cacheKey);
      if (cached?.length) {
        memory.set(key, cached);
        return cached.map((verse) => ({ ...verse }));
      }

      const verses = normalizeTafsir(await request(buildTafsirUrl(edition, surah, { baseUrl })));
      if (verses.length) {
        await cache.set(cacheKey, verses);
        memory.set(key, verses);
      }
      return verses.map((verse) => ({ ...verse }));
    },

    /** @param {string} edition @param {number} surah */
    async hasSurah(edition, surah) {
      const cache = await getCache();
      const cached = await cache.get(CACHE_KEYS.surah(edition, surah));
      return Boolean(cached?.length);
    },

    /** Whether a tafsir has been fully downloaded. @param {string} edition */
    async status(edition) {
      const cache = await getCache();
      const flag = await cache.get(CACHE_KEYS.flag(edition));
      return {
        edition,
        downloaded: Boolean(flag?.completed),
        surahs: flag?.count ?? 0,
        total: SURAH_COUNT,
        at: flag?.at ?? null,
        bytes: flag?.bytes ?? 0,
      };
    },

    /** Status for every curated tafsir, for the Settings list. */
    async statusAll() {
      return Promise.all(TAFSIRS.map((tafsir) => api.status(tafsir.id)));
    },

    /**
     * Download a whole tafsir (114 files) so it works offline afterwards.
     * Already-present surahs are skipped, so it can resume after a failure.
     *
     * @param {string} edition
     * @param {{onProgress?: (state:{done:number,total:number,surah:number}) => void}} [progressOptions]
     */
    async download(edition, progressOptions = {}) {
      const cache = await getCache();
      let done = 0;
      /** @type {number[]} */
      const failed = [];

      for (let surah = 1; surah <= SURAH_COUNT; surah += 1) {
        // eslint-disable-next-line no-await-in-loop
        if (!(await api.hasSurah(edition, surah))) {
          try {
            // eslint-disable-next-line no-await-in-loop
            await api.getSurah(edition, surah);
          } catch {
            failed.push(surah);
          }
        }
        done += 1;
        progressOptions.onProgress?.({ done, total: SURAH_COUNT, surah });
      }

      const count = SURAH_COUNT - failed.length;
      await cache.set(CACHE_KEYS.flag(edition), {
        completed: failed.length === 0,
        count,
        at: Date.now(),
      });
      return { edition, downloaded: failed.length === 0, surahs: count, failed };
    },

    /** Remove a downloaded tafsir from the browser. @param {string} edition */
    async remove(edition) {
      const cache = await getCache();
      for (let surah = 1; surah <= SURAH_COUNT; surah += 1) {
        // eslint-disable-next-line no-await-in-loop
        await cache.delete(CACHE_KEYS.surah(edition, surah));
        memory.delete(`${edition}:${surah}`);
      }
      await cache.delete(CACHE_KEYS.flag(edition));
      return true;
    },

    async clear() {
      for (const tafsir of TAFSIRS) await api.remove(tafsir.id);
    },
  };

  return api;
}
