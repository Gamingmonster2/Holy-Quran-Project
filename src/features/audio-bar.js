/**
 * Persistent audio bar — web counterpart of `feature:audiobar`.
 *
 * Subscribes to the player, renders the current position, exposes the
 * memorisation controls (repeat each ayah) and the playback speed, and
 * re-broadcasts ayah changes as a `quran:ayah` DOM event so the reader can
 * highlight and follow along.
 */
import { h } from '../core/dom.js';
import { MAX_RATE, MIN_RATE, RECITERS, STYLE_LABELS, getReciter } from '../data/audio.js';
import { getSurah } from '../data/surahs.js';
import { toArabicDigits } from '../core/quran-info.js';

/** Repeat counts the memorisation button cycles through; `null` = off. */
export const REPEAT_CYCLE = [null, 2, 3, 5];
const RATE_STEP = 0.05;

/** @param {number} rate */
function formatRate(rate) {
  const text = Number(rate).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${toArabicDigits(text)}×`;
}

/**
 * @param {any} ctx
 * @returns {{element: HTMLElement, destroy: () => void}}
 */
export function createAudioBar(ctx) {
  const label = h('span', { class: 'audio-bar__label', text: 'لم تبدأ التلاوة' });
  const reciterLabel = h('span', { class: 'audio-bar__reciter' });
  const status = h('span', { class: 'audio-bar__status' });

  const playButton = h('button', {
    class: 'audio-bar__button audio-bar__button--play',
    type: 'button',
    title: 'تشغيل/إيقاف',
    'aria-label': 'تشغيل أو إيقاف التلاوة',
    text: '▶',
    onclick: () => ctx.player.toggle(),
  });

  const rateLabel = h('button', {
    class: 'audio-bar__button audio-bar__button--rate',
    type: 'button',
    title: 'اضغط للعودة إلى سرعة القارئ تلقائيًا',
    'aria-label': 'سرعة التلاوة — اضغط للعودة إلى الوضع التلقائي',
    text: '١×',
    onclick: () => {
      ctx.player.setRate(null);
      ctx.toast('السرعة الآن تتبع القارئ تلقائيًا');
    },
  });

  const slowerButton = h('button', {
    class: 'audio-bar__button audio-bar__button--icon',
    type: 'button',
    title: 'إبطاء التلاوة',
    'aria-label': 'إبطاء التلاوة',
    text: '−',
    onclick: () => ctx.player.setRate(Math.max(MIN_RATE, ctx.player.getState().rate - RATE_STEP)),
  });

  const fasterButton = h('button', {
    class: 'audio-bar__button audio-bar__button--icon',
    type: 'button',
    title: 'تسريع التلاوة',
    'aria-label': 'تسريع التلاوة',
    text: '+',
    onclick: () => ctx.player.setRate(Math.min(MAX_RATE, ctx.player.getState().rate + RATE_STEP)),
  });

  const memoryButton = h('button', {
    class: 'audio-bar__button',
    type: 'button',
    title: 'وضع الحفظ: تكرار كل آية عدة مرات',
    'aria-label': 'تبديل وضع الحفظ',
    text: 'الحفظ: معطّل',
    onclick: () => {
      const state = ctx.player.getState();
      const index = state.memorization ? REPEAT_CYCLE.indexOf(state.repeatCount) : 0;
      const next = REPEAT_CYCLE[(index + 1) % REPEAT_CYCLE.length];
      if (next == null) {
        ctx.player.setMemorization(false);
        ctx.toast('أُوقف وضع الحفظ');
      } else {
        ctx.player.setRepeatCount(next);
        ctx.player.setMemorization(true);
        ctx.toast(`وضع الحفظ: تكرار كل آية ${toArabicDigits(next)} مرات`);
      }
    },
  });

  const openLink = h('a', { class: 'audio-bar__link', href: '#/', text: 'فتح' });

  // Quick reciter switch, so the reader never has to open Settings mid-listen.
  const reciterSelect = h('select', {
    class: 'audio-bar__select',
    'aria-label': 'اختيار القارئ',
    title: 'تغيير القارئ',
  });
  for (const [style, label] of Object.entries(STYLE_LABELS)) {
    const group = RECITERS.filter((reciter) => reciter.style === style);
    if (!group.length) continue;
    reciterSelect.append(
      h(
        'optgroup',
        { label },
        group.map((reciter) => h('option', { value: reciter.id, text: reciter.name })),
      ),
    );
  }
  reciterSelect.addEventListener('change', () => {
    const reciter = ctx.player.setReciter(reciterSelect.value);
    ctx.toast(`${reciter.name} — السرعة ${toArabicDigits(String(reciter.defaultRate))}×`);
  });

  const root = h('div', { class: 'audio-bar', hidden: true, role: 'region', 'aria-label': 'مشغل التلاوة' }, [
    h('div', { class: 'audio-bar__controls' }, [
      h('button', {
        class: 'audio-bar__button',
        type: 'button',
        title: 'الآية السابقة',
        'aria-label': 'الآية السابقة',
        text: '⏮',
        onclick: () => ctx.player.previous(),
      }),
      playButton,
      h('button', {
        class: 'audio-bar__button',
        type: 'button',
        title: 'الآية التالية',
        'aria-label': 'الآية التالية',
        text: '⏭',
        onclick: () => ctx.player.next(),
      }),
    ]),
    h('div', { class: 'audio-bar__info' }, [label, reciterLabel]),
    h('div', { class: 'audio-bar__right' }, [
      status,
      reciterSelect,
      h('div', { class: 'audio-bar__rate', role: 'group', 'aria-label': 'سرعة التلاوة' }, [
        slowerButton,
        rateLabel,
        fasterButton,
      ]),
      memoryButton,
      openLink,
      h('button', {
        class: 'audio-bar__button audio-bar__button--icon',
        type: 'button',
        title: 'إغلاق المشغل',
        'aria-label': 'إغلاق المشغل',
        text: '✕',
        onclick: () => {
          ctx.player.stop();
          root.hidden = true;
        },
      }),
    ]),
  ]);

  let lastKey = '';
  const unsubscribe = ctx.player.subscribe((state) => {
    if (!state.surah) {
      root.hidden = true;
      return;
    }
    root.hidden = false;

    // Keep the quick picker in sync without firing its change handler.
    if (reciterSelect.value !== state.reciterId) reciterSelect.value = state.reciterId;

    const surah = getSurah(state.surah);
    const reciter = getReciter(state.reciterId);
    const repeatNote =
      state.memorization && state.repeatCount > 1
        ? ` · تكرار ${toArabicDigits(state.repeatIndex)}/${toArabicDigits(state.repeatCount)}`
        : '';

    label.textContent = `${surah ? `سورة ${surah.nameArabic}` : `سورة ${state.surah}`} · الآية ${toArabicDigits(state.ayah)}${repeatNote}`;
    reciterLabel.textContent = `${reciter.name} · ${state.rateMode === 'auto' ? 'سرعة تلقائية' : 'سرعة يدوية'}`;
    playButton.textContent = state.playing ? '⏸' : '▶';
    rateLabel.textContent = formatRate(state.rate);
    rateLabel.classList.toggle('is-manual', state.rateMode === 'manual');
    memoryButton.textContent = state.memorization ? `الحفظ: ${toArabicDigits(state.repeatCount)}×` : 'الحفظ: معطّل';
    memoryButton.classList.toggle('is-active', state.memorization);
    status.textContent = state.error ? state.error : state.loading ? 'جارٍ التحميل…' : '';
    status.classList.toggle('is-error', Boolean(state.error));
    openLink.href = `#/sura/${state.surah}?ayah=${state.ayah}`;

    const key = `${state.surah}:${state.ayah}:${state.playing}`;
    if (key !== lastKey) {
      lastKey = key;
      document.dispatchEvent(new CustomEvent('quran:ayah', { detail: { surah: state.surah, ayah: state.ayah } }));
    }
  });

  return { element: root, destroy: unsubscribe };
}
