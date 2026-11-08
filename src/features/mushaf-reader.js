/**
 * Mushaf page reader — web counterpart of `pages:madani`.
 *
 * Route: `#/page/:page` (1..604).
 *
 * Page images are large (~1.9 MB each), so they are downloaded through
 * `src/data/pages.js` with a progress bar and cached in IndexedDB. The second
 * visit to a page is instant and works offline. If every mirror fails, the page
 * falls back to the text of its surah instead of showing a dead end.
 */
import { h, toast, clear } from '../core/dom.js';
import {
  JUZ_NAMES, clampPage, isValidPage, juzForPage, pageLabel, surahForPage, surahsOnPage, toArabicDigits,
} from '../core/quran-info.js';
import { formatBytes } from '../data/pages.js';
import { getSurah } from '../data/surahs.js';

/** How many verses of the fallback text to show before linking out. */
const FALLBACK_VERSE_LIMIT = 15;

/**
 * @param {any} ctx
 * @param {{params: Record<string,string>}} route
 * @returns {Promise<HTMLElement>}
 */
export async function render(ctx, route) {
  const page = clampPage(Number(route.params.page));
  if (!isValidPage(Number(route.params.page))) {
    toast(`الصفحة خارج النطاق — تم فتح الصفحة ${toArabicDigits(page)}`);
  }

  const settings = ctx.store.getState().settings;
  const container = h('div', { class: 'page page--mushaf' });
  const surah = surahForPage(page);
  const surahNumber = surah?.number ?? 1;
  const bookmarkTarget = { type: /** @type {'page'} */ ('page'), page };

  ctx.store.addRecentPage(page, { surah: surahNumber });
  ctx.store.setLastRead({ surah: surahNumber, ayah: 1, page });

  const bookmarkButton = h('button', {
    class: `btn${ctx.store.isBookmarked(bookmarkTarget) ? ' is-active' : ''}`,
    type: 'button',
    text: ctx.store.isBookmarked(bookmarkTarget) ? '★ علامة الصفحة' : '☆ علامة الصفحة',
    onclick: () => {
      const nowBookmarked = ctx.store.toggleBookmark(bookmarkTarget);
      bookmarkButton.textContent = nowBookmarked ? '★ علامة الصفحة' : '☆ علامة الصفحة';
      bookmarkButton.classList.toggle('is-active', nowBookmarked);
      toast(nowBookmarked ? `حُفظت الصفحة ${toArabicDigits(page)}` : 'أُزيلت علامة الصفحة');
    },
  });

  const jumpInput = h('input', {
    class: 'input input--tiny',
    type: 'number',
    min: '1',
    max: '604',
    value: String(page),
    'aria-label': 'رقم الصفحة',
  });
  const jump = () => {
    const value = Number(jumpInput.value);
    if (isValidPage(value)) ctx.navigate(`/page/${value}`);
    else toast('أدخل رقم صفحة بين ١ و ٦٠٤');
  };
  jumpInput.addEventListener('keydown', (event) => {
    if (/** @type {KeyboardEvent} */ (event).key === 'Enter') jump();
  });

  container.append(
    h('header', { class: 'reader-header reader-header--compact' }, [
      h('h1', { class: 'reader-header__title', text: pageLabel(page) }),
      h('p', {
        class: 'reader-header__meta',
        text: `السور في هذه الصفحة: ${surahsOnPage(page).map((item) => `سورة ${item.nameArabic}`).join(' · ')}`,
      }),
    ]),
    h('div', { class: 'toolbar' }, [
      h('a', { class: 'btn', href: `#/page/${Math.max(1, page - 1)}`, text: '‹ السابقة' }),
      h('a', { class: 'btn', href: `#/page/${Math.min(604, page + 1)}`, text: 'التالية ›' }),
      h('span', { class: 'toolbar__group' }, [
        h('label', { class: 'toolbar__label', for: 'page-jump', text: 'اذهب إلى' }),
        jumpInput,
        h('button', { class: 'btn', type: 'button', text: 'فتح', onclick: jump }),
      ]),
      bookmarkButton,
      h('a', { class: 'btn', href: `#/sura/${surahNumber}`, text: 'قراءة بالآيات' }),
      h('span', { class: 'toolbar__spacer' }),
      h('span', { class: 'toolbar__hint', text: JUZ_NAMES[juzForPage(page) - 1] }),
    ]),
  );

  // ------------------------------------------------------------------ the page
  const imageHost = h('div', { class: 'mushaf' });
  const progressBar = h('div', { class: 'mushaf-progress__bar' });
  const progressText = h('span', { class: 'mushaf-progress__text', text: 'جارٍ تحميل صورة الصفحة…' });
  const progress = h('div', { class: 'mushaf-progress', role: 'status' }, [
    h('div', { class: 'mushaf-progress__track' }, [progressBar]),
    progressText,
  ]);
  const badge = h('span', { class: 'mushaf__badge', hidden: true });
  const image = h('img', {
    class: 'mushaf__image',
    alt: `صفحة ${toArabicDigits(page)} من المصحف`,
    decoding: 'async',
  });

  /** @param {{received:number, total:number}} state */
  const onProgress = ({ received, total }) => {
    const percent = total ? Math.min(100, Math.round((received / total) * 100)) : 0;
    progressBar.style.width = `${percent}%`;
    progressText.textContent = total
      ? `جارٍ تحميل صورة الصفحة… ${toArabicDigits(percent)}٪ (${formatBytes(received)} من ${formatBytes(total)})`
      : `جارٍ تحميل صورة الصفحة… ${formatBytes(received)}`;
  };

  let fallbackShown = false;
  /**
   * If every mirror fails, show the surah text rather than an empty box.
   * @param {string} reason
   */
  const showTextFallback = async (reason) => {
    if (fallbackShown) return;
    fallbackShown = true;
    progress.hidden = true;
    clear(imageHost);
    imageHost.append(
      h('div', { class: 'notice notice--warn' }, [
        h('p', { text: `${reason}. سيتم عرض نص السورة بدلًا من صورة الصفحة.` }),
        h('div', { class: 'card__actions' }, [
          h('a', { class: 'btn', href: '#/settings', text: 'تحديد مرآة صور أخرى' }),
          h('a', { class: 'btn', href: `#/sura/${surahNumber}`, text: `قراءة سورة ${surah?.nameArabic ?? ''} كاملة` }),
        ]),
      ]),
    );
    const textHost = h('div', { class: 'mushaf__text' });
    imageHost.append(textHost);
    textHost.append(h('p', { class: 'loading', text: 'جارٍ تحميل نص السورة…' }));
    try {
      const payload = await ctx.api.getSurah(surahNumber);
      clear(textHost);
      for (const verse of payload.verses.slice(0, FALLBACK_VERSE_LIMIT)) {
        textHost.append(
          h('p', { class: 'mushaf__ayah' }, [
            h('span', { class: 'mushaf__ayah-ref', text: `${surah?.nameArabic ?? ''} ${toArabicDigits(verse.ayah)}` }),
            h('span', { class: 'mushaf__ayah-text', dir: 'rtl', lang: 'ar', text: verse.text }),
          ]),
        );
      }
      if (payload.verses.length > FALLBACK_VERSE_LIMIT) {
        textHost.append(
          h('p', {
            class: 'field__hint',
            text: `تُعرض أول ${toArabicDigits(FALLBACK_VERSE_LIMIT)} آية فقط من ${toArabicDigits(payload.verses.length)}.`,
          }),
        );
      }
    } catch (error) {
      clear(textHost);
      textHost.append(h('p', { class: 'empty', text: error?.message ?? 'تعذّر تحميل نص السورة أيضًا.' }));
    }
  };

  imageHost.append(progress, image, badge);
  container.append(imageHost);

  // Load in the background so the toolbar is usable immediately.
  (async () => {
    try {
      const result = await ctx.pages.load(page, {
        customBase: settings.mushafImageBase,
        onProgress,
      });

      image.addEventListener('load', () => {
        imageHost.classList.add('is-loaded');
        progress.hidden = true;
      });
      image.addEventListener('error', () => {
        showTextFallback('تعذّر تحميل صورة الصفحة من كل المرايا المتاحة');
      });
      image.src = result.url;

      if (result.cached) {
        badge.textContent = 'محفوظة محليًا — تُفتح فورًا';
        badge.hidden = false;
      } else if (result.bytes) {
        badge.textContent = `${formatBytes(result.bytes)} — حُفظت للقراءة دون إنترنت`;
        badge.hidden = false;
      }

      // Warm the neighbouring pages so paging feels instant next time.
      const prefetchOptions = { customBase: settings.mushafImageBase };
      if (page < 604) ctx.pages.prefetch(page + 1, prefetchOptions);
      if (page > 1) ctx.pages.prefetch(page - 1, prefetchOptions);
    } catch (error) {
      showTextFallback(error?.message ?? 'تعذّر تحميل صورة الصفحة');
    }
  })();

  container.append(
    h('div', { class: 'mushaf__nav' }, [
      h('a', { class: 'btn btn--big', href: `#/page/${Math.max(1, page - 1)}`, text: '‹ الصفحة السابقة' }),
      h('a', { class: 'btn btn--big', href: `#/page/${Math.min(604, page + 1)}`, text: 'الصفحة التالية ›' }),
    ]),
  );

  // ------------------------------------------------------------------ gestures
  let touchStartX = 0;
  container.addEventListener('touchstart', (event) => {
    touchStartX = event.changedTouches[0].clientX;
  }, { passive: true });
  container.addEventListener('touchend', (event) => {
    const delta = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(delta) < 60) return;
    // RTL: swiping right moves to the next page.
    if (delta > 0 && page < 604) ctx.navigate(`/page/${page + 1}`);
    if (delta < 0 && page > 1) ctx.navigate(`/page/${page - 1}`);
  }, { passive: true });

  const onKeyDown = (event) => {
    if (/** @type {KeyboardEvent} */ (event).key === 'ArrowLeft' && page < 604) ctx.navigate(`/page/${page + 1}`);
    if (/** @type {KeyboardEvent} */ (event).key === 'ArrowRight' && page > 1) ctx.navigate(`/page/${page - 1}`);
  };
  document.addEventListener('keydown', onKeyDown);
  ctx.onCleanup(() => document.removeEventListener('keydown', onKeyDown));

  return container;
}
