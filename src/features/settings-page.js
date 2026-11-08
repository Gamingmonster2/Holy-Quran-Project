/**
 * Settings — web counterpart of `common:preference`.
 *
 * Route: `#/settings`
 */
import { h, clear, toast } from '../core/dom.js';
import { DEFAULT_SETTINGS } from '../core/store.js';
import { RECITERS, STYLE_LABELS } from '../data/audio.js';
import { FEATURED_TRANSLATIONS } from '../data/translations.js';
import { formatBytes } from '../data/pages.js';
import { MADANI_PAGE_COUNT, TOTAL_AYAHS } from '../data/surahs.js';
import { toArabicDigits } from '../core/quran-info.js';

/** @param {string} label @param {HTMLElement} control @param {string} [hint] */
function field(label, control, hint) {
  return h('div', { class: 'field' }, [
    h('label', { class: 'field__label', text: label }),
    control,
    hint ? h('p', { class: 'field__hint', text: hint }) : null,
  ]);
}

/** @param {any} ctx @returns {Promise<HTMLElement>} */
export async function render(ctx) {
  const container = h('div', { class: 'page page--settings' });
  const settings = ctx.store.getState().settings;

  container.append(
    h('header', { class: 'reader-header reader-header--compact' }, [
      h('h1', { class: 'reader-header__title', text: 'الإعدادات' }),
      h('p', { class: 'reader-header__meta', text: 'كل الإعدادات تُحفظ في متصفحك فقط.' }),
    ]),
  );

  // -------------------------------------------------------------------- display
  const themeSelect = h(
    'select',
    { class: 'select' },
    [
      ['sepia', 'بيج — مثل الكتب القديمة (الافتراضي)'],
      ['light', 'أبيض وأسود — بخلفية رمادية فاتحة'],
      ['dark', 'ليلي'],
      ['auto', 'تلقائي حسب النظام'],
    ].map(([value, label]) => h('option', { value, text: label, selected: settings.theme === value ? 'selected' : undefined })),
  );
  themeSelect.addEventListener('change', () => ctx.store.setSetting('theme', themeSelect.value));

  const fontSelect = h(
    'select',
    { class: 'select' },
    [1, 2, 3, 4, 5, 6].map((size) =>
      h('option', { value: String(size), text: `${toArabicDigits(size)} — ${['صغير جدًا', 'صغير', 'متوسط', 'كبير', 'كبير جدًا', 'ضخم'][size - 1]}`, selected: settings.fontSize === size ? 'selected' : undefined }),
    ),
  );
  fontSelect.addEventListener('change', () => ctx.store.setSetting('fontSize', Number(fontSelect.value)));

  const autoScroll = h('input', { type: 'checkbox', checked: settings.autoScroll ? 'checked' : undefined });
  autoScroll.addEventListener('change', () => ctx.store.setSetting('autoScroll', autoScroll.checked));

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'العرض' }),
      field('المظهر', themeSelect),
      field('حجم خط النص القرآني', fontSelect),
      field('تتبّع الآية أثناء التلاوة', autoScroll, 'يمرّر الشاشة تلقائيًا إلى الآية التي تُتلى.'),
    ]),
  );

  // ----------------------------------------------------------------- translation
  const translationToggle = h('input', { type: 'checkbox', checked: settings.translationEnabled ? 'checked' : undefined });
  translationToggle.addEventListener('change', () => ctx.store.setSetting('translationEnabled', translationToggle.checked));

  const editionSelect = h(
    'select',
    { class: 'select' },
    FEATURED_TRANSLATIONS.map((edition) =>
      h('option', { value: edition.id, text: edition.label, selected: settings.translationEdition === edition.id ? 'selected' : undefined }),
    ),
  );
  editionSelect.addEventListener('change', () => {
    ctx.store.setSetting('translationEdition', editionSelect.value);
    toast('تم تغيير الترجمة');
  });

  const catalogStatus = h('p', { class: 'field__hint' });
  const catalogButton = h('button', {
    class: 'btn',
    type: 'button',
    text: 'تحميل كل اللغات المتاحة',
    onclick: async () => {
      catalogButton.disabled = true;
      catalogStatus.textContent = 'جارٍ تحميل القائمة…';
      try {
        const editions = await ctx.translations.listEditions();
        const languages = new Set(editions.map((edition) => edition.language));
        catalogStatus.textContent = `تم تحميل ${toArabicDigits(editions.length)} إصدارًا في ${toArabicDigits(languages.size)} لغة.`;
        for (const edition of editions) {
          if (editionSelect.querySelector(`option[value="${CSS.escape(edition.id)}"]`)) continue;
          editionSelect.append(
            h('option', {
              value: edition.id,
              text: `${edition.language} — ${edition.label}`,
              selected: settings.translationEdition === edition.id ? 'selected' : undefined,
            }),
          );
        }
      } catch (error) {
        catalogStatus.textContent = `تعذّر التحميل: ${error?.message ?? 'خطأ غير معروف'}`;
      } finally {
        catalogButton.disabled = false;
      }
    },
  });

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'الترجمة والتفسير' }),
      field('إظهار الترجمة', translationToggle),
      field('الإصدار', editionSelect),
      h('div', { class: 'card__actions' }, [catalogButton]),
      catalogStatus,
    ]),
  );

  // --------------------------------------------------------------------- tafsir
  // Same pattern as the Android app: nothing is stored until the reader asks
  // for it, then it is kept locally and works offline.
  const tafsirToggle = h('input', { type: 'checkbox', checked: settings.tafsirEnabled ? 'checked' : undefined });
  tafsirToggle.addEventListener('change', () => {
    ctx.store.setSetting('tafsirEnabled', tafsirToggle.checked);
    toast(tafsirToggle.checked ? 'سيظهر التفسير أسفل كل آية' : 'أُخفي التفسير');
  });

  const tafsirSelect = h(
    'select',
    { class: 'select' },
    ctx.tafsirs.list().map((tafsir) =>
      h('option', {
        value: tafsir.id,
        text: `${tafsir.name} — ${tafsir.note}`,
        selected: settings.tafsirEdition === tafsir.id ? 'selected' : undefined,
      }),
    ),
  );
  tafsirSelect.addEventListener('change', () => {
    ctx.store.setSetting('tafsirEdition', tafsirSelect.value);
    toast('تم اختيار التفسير');
  });

  const tafsirList = h('div', { class: 'tafsir-list' });
  const tafsirSummary = h('p', { class: 'field__hint' });

  const renderTafsirList = async () => {
    const statuses = await ctx.tafsirs.statusAll();
    clear(tafsirList);
    let downloadedCount = 0;

    for (const tafsir of ctx.tafsirs.list()) {
      const status = statuses.find((entry) => entry.edition === tafsir.id);
      if (status?.downloaded) downloadedCount += 1;

      const progressText = h('span', { class: 'tafsir-row__status' });
      const bar = h('div', { class: 'mushaf-progress__bar' });
      const barTrack = h('div', { class: 'mushaf-progress__track' }, [bar]);
      barTrack.hidden = true;

      if (status?.downloaded) {
        progressText.textContent = 'محفوظ محليًا — يعمل دون إنترنت';
        progressText.classList.add('is-ok');
      } else if (status?.surahs) {
        progressText.textContent = `محفوظ جزئيًا (${toArabicDigits(status.surahs)}/${toArabicDigits(status.total)} سورة)`;
      } else {
        progressText.textContent = 'غير محفوظ — يُجلب عند الحاجة فقط';
      }

      const downloadButton = h('button', {
        class: 'btn',
        type: 'button',
        text: status?.downloaded ? 'إعادة التنزيل' : 'تنزيل',
        onclick: async () => {
          downloadButton.disabled = true;
          removeButton.disabled = true;
          barTrack.hidden = false;
          try {
            const result = await ctx.tafsirs.download(tafsir.id, {
              onProgress: ({ done, total }) => {
                bar.style.width = `${Math.round((done / total) * 100)}%`;
                progressText.textContent = `جارٍ التنزيل… ${toArabicDigits(done)} من ${toArabicDigits(total)} سورة`;
              },
            });
            toast(
              result.downloaded
                ? `تم تنزيل «${tafsir.name}» كاملًا`
                : `اكتمل جزئيًا — فشلت ${toArabicDigits(result.failed.length)} سورة`,
            );
          } catch (error) {
            toast(error?.message ?? 'فشل التنزيل');
          } finally {
            downloadButton.disabled = false;
            removeButton.disabled = false;
            await renderTafsirList();
          }
        },
      });

      const removeButton = h('button', {
        class: 'btn btn--danger',
        type: 'button',
        text: 'حذف',
        disabled: !status?.surahs,
        onclick: async () => {
          await ctx.tafsirs.remove(tafsir.id);
          toast(`حُذف «${tafsir.name}» من الجهاز`);
          await renderTafsirList();
        },
      });

      tafsirList.append(
        h('div', { class: 'tafsir-row' }, [
          h('div', { class: 'tafsir-row__info' }, [
            h('strong', { text: tafsir.name }),
            h('span', { class: 'tafsir-row__note', text: tafsir.note }),
            progressText,
            barTrack,
          ]),
          h('div', { class: 'tafsir-row__actions' }, [downloadButton, removeButton]),
        ]),
      );
    }

    tafsirSummary.textContent = `${toArabicDigits(downloadedCount)} من ${toArabicDigits(ctx.tafsirs.list().length)} تفسيرًا محفوظ على جهازك.`;
  };

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'التفاسير' }),
      h('p', {
        class: 'field__hint',
        text: 'لا يُحمَّل أي تفسير إلا عندما تطلبه. بعد التنزيل يُحفظ في جهازك ويعمل دون إنترنت، ويمكنك حذفه في أي وقت.',
      }),
      field('إظهار التفسير أسفل الآيات', tafsirToggle),
      field('التفسير المختار', tafsirSelect),
      tafsirList,
      tafsirSummary,
    ]),
  );
  await renderTafsirList();

  // ----------------------------------------------------------------------- audio
  // Reciters are grouped (مرتّل / مجوّد / المصحف المعلّم) and each one shows the
  // playback speed that suits it, because switching reciter switches the speed.
  const reciterSelect = h('select', { class: 'select' });
  for (const [style, label] of Object.entries(STYLE_LABELS)) {
    const group = RECITERS.filter((reciter) => reciter.style === style);
    if (!group.length) continue;
    reciterSelect.append(
      h(
        'optgroup',
        { label },
        group.map((reciter) =>
          h('option', {
            value: reciter.id,
            text: `${reciter.name} — سرعة ${toArabicDigits(String(reciter.defaultRate))}×`,
            selected: settings.reciterId === reciter.id ? 'selected' : undefined,
          }),
        ),
      ),
    );
  }
  reciterSelect.addEventListener('change', () => {
    const reciter = ctx.player.setReciter(reciterSelect.value);
    toast(`${reciter.name} — السرعة ${toArabicDigits(String(reciter.defaultRate))}×`);
    ctx.rerender();
  });

  const rateSelect = h(
    'select',
    { class: 'select' },
    [
      ['auto', 'تلقائي — حسب القارئ المختار'],
      ['manual', 'يدوي — سرعة ثابتة مهما تغيّر القارئ'],
    ].map(([value, label]) => h('option', { value, text: label, selected: settings.rateMode === value ? 'selected' : undefined })),
  );
  rateSelect.addEventListener('change', () => {
    if (rateSelect.value === 'auto') ctx.player.setRate(null);
    else ctx.player.setRate(settings.playbackRate || 1);
    ctx.rerender();
  });

  const manualRateSelect = h(
    'select',
    { class: 'select' },
    [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.5].map((rate) =>
      h('option', {
        value: String(rate),
        text: `${toArabicDigits(String(rate))}×`,
        selected: Number(settings.playbackRate) === rate ? 'selected' : undefined,
      }),
    ),
  );
  manualRateSelect.disabled = settings.rateMode !== 'manual';
  manualRateSelect.addEventListener('change', () => {
    ctx.player.setRate(Number(manualRateSelect.value));
    ctx.rerender();
  });

  const memoryToggle = h('input', { type: 'checkbox', checked: settings.memorizationMode ? 'checked' : undefined });
  memoryToggle.addEventListener('change', () => {
    ctx.player.setMemorization(memoryToggle.checked);
    if (memoryToggle.checked) toast(`وضع الحفظ مُفعّل — تكرار كل آية ${toArabicDigits(settings.ayahRepeatCount)} مرات`);
    ctx.rerender();
  });

  const repeatCountSelect = h(
    'select',
    { class: 'select' },
    [2, 3, 4, 5, 7, 10].map((count) =>
      h('option', {
        value: String(count),
        text: `${toArabicDigits(count)} مرات`,
        selected: Number(settings.ayahRepeatCount) === count ? 'selected' : undefined,
      }),
    ),
  );
  repeatCountSelect.disabled = !settings.memorizationMode;
  repeatCountSelect.addEventListener('change', () => ctx.player.setRepeatCount(Number(repeatCountSelect.value)));

  const surahRepeatToggle = h('input', { type: 'checkbox', checked: settings.surahRepeat ? 'checked' : undefined });
  surahRepeatToggle.addEventListener('change', () => {
    ctx.store.setSetting('surahRepeat', surahRepeatToggle.checked);
    ctx.player.syncSettings();
  });

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'التلاوة' }),
      field(
        'القارئ',
        reciterSelect,
        'يتغيّر مع القارئ سرعة التلاوة تلقائيًا. «المصحف المعلّم» تسجيلات مخصّصة للحفظ (أبطأ وأوضح).',
      ),
      field('سرعة التلاوة', rateSelect),
      field('السرعة اليدوية', manualRateSelect, settings.rateMode === 'manual' ? 'السرعة المثبّتة حاليًا.' : 'اختر «يدوي» أعلاه لتفعيل هذا الخيار.'),
      field('وضع الحفظ', memoryToggle, 'يكرّر كل آية عدة مرات مع إبطاء السرعة، لمساعدة الحفظ.'),
      field('عدد التكرارات لكل آية', repeatCountSelect),
      field('المتابعة إلى السورة التالية', surahRepeatToggle, 'بعد آخر آية في السورة ينتقل تلقائيًا إلى السورة التالية.'),
    ]),
  );

  // ------------------------------------------------------------------------ data
  const imageBaseInput = h('input', {
    class: 'input',
    value: settings.mushafImageBase,
    placeholder: 'https://example.com/pages',
    'aria-label': 'مصدر صور المصحف',
  });
  imageBaseInput.addEventListener('change', () => ctx.store.setSetting('mushafImageBase', imageBaseInput.value.trim()));

  const reportHost = h('div', { class: 'storage-report' });
  const refreshReport = async () => {
    const report = await ctx.api.storageReport();
    const pageStats = await ctx.pages.stats();
    const tafsirStatuses = await ctx.tafsirs.statusAll();
    const savedTafsirs = tafsirStatuses.filter((status) => status.surahs > 0).length;

    reportHost.replaceChildren(
      h('ul', { class: 'kv-list' }, [
        h('li', {}, [h('span', { text: 'نوع التخزين' }), h('strong', { text: report.backend === 'indexeddb' ? 'IndexedDB' : 'ذاكرة مؤقتة (لا يُحفظ)' })]),
        h('li', {}, [h('span', { text: 'نص القرآن محفوظ' }), h('strong', { text: report.hasFullText ? `نعم (${toArabicDigits(report.fullTextVerses)} آية من ${toArabicDigits(TOTAL_AYAHS)})` : 'لا' })]),
        h('li', {}, [h('span', { text: 'صور صفحات المصحف محفوظة' }), h('strong', { text: pageStats.pages ? `${toArabicDigits(pageStats.pages)} صفحة (~${formatBytes(pageStats.bytes)})` : 'لا شيء' })]),
        h('li', {}, [h('span', { text: 'تفاسير محفوظة' }), h('strong', { text: `${toArabicDigits(savedTafsirs)} من ${toArabicDigits(tafsirStatuses.length)}` })]),
        h('li', {}, [h('span', { text: 'عدد المدخلات المخزَّنة' }), h('strong', { text: toArabicDigits(report.entries) })]),
        h('li', {}, [h('span', { text: 'علامات محفوظة' }), h('strong', { text: toArabicDigits(ctx.store.getState().bookmarks.length) })]),
        h('li', {}, [h('span', { text: 'صفحات مقروءة أخيرًا' }), h('strong', { text: toArabicDigits(ctx.store.listRecentPages().length) })]),
      ]),
    );
  };

  const downloadTextButton = h('button', {
    class: 'btn btn--primary',
    type: 'button',
    text: 'تنزيل نص القرآن كاملًا (للقراءة دون إنترنت)',
    onclick: async () => {
      downloadTextButton.disabled = true;
      const original = downloadTextButton.textContent;
      downloadTextButton.textContent = 'جارٍ التنزيل…';
      try {
        const verses = await ctx.api.downloadFullText();
        toast(`تم تنزيل ${toArabicDigits(verses.length)} آية`);
        await refreshReport();
      } catch (error) {
        toast(error?.message ?? 'فشل التنزيل');
      } finally {
        downloadTextButton.textContent = original;
        downloadTextButton.disabled = false;
      }
    },
  });

  const clearCacheButton = h('button', {
    class: 'btn btn--danger',
    type: 'button',
    text: 'حذف النص المخزَّن',
    onclick: async () => {
      await ctx.api.clearCache();
      toast('حُذف النص المخزَّن');
      await refreshReport();
    },
  });

  const clearPagesButton = h('button', {
    class: 'btn btn--danger',
    type: 'button',
    text: 'حذف صور المصحف المخزَّنة',
    onclick: async () => {
      await ctx.pages.clear();
      toast('حُذفت صور المصحف من الجهاز');
      await refreshReport();
    },
  });

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'البيانات والتخزين' }),
      field('مصدر صور المصحف (اختياري)', imageBaseInput, 'اتركه فارغًا لاستخدام المصادر المدمجة. اكتب مسارًا ينتهي بدون / ليصبح {base}/{page}.png.'),
      h('div', { class: 'card__actions' }, [downloadTextButton, clearCacheButton, clearPagesButton]),
      reportHost,
      h('p', { class: 'field__hint', text: `صور المصحف ${toArabicDigits(MADANI_PAGE_COUNT)} صفحة من مشروع quran.com-images، والتلاوات من everyayah.com.` }),
    ]),
  );
  await refreshReport();

  // ----------------------------------------------------------------------- about
  const resetButton = h('button', {
    class: 'btn btn--danger',
    type: 'button',
    text: 'إعادة الإعدادات إلى الوضع الافتراضي',
    onclick: () => {
      ctx.store.resetSettings();
      toast('أُعيدت الإعدادات الافتراضية');
      ctx.rerender();
    },
  });

  container.append(
    h('section', { class: 'card' }, [
      h('h2', { class: 'card__title', text: 'حول التطبيق' }),
      h('p', {
        text:
          'تطبيق ويب لقراءة القرآن الكريم، مبني بإلهام من مشروع Quran for Android مفتوح المصدر. ' +
          'الكود تحت رخصة GPL-3.0، أما النصوص والترجمات والتلاوات فلكل مصدر رخصته الخاصة — ' +
          'استخدم التطبيق لأغراض غير تجارية.',
      }),
      h('ul', { class: 'link-list' }, [
        h('li', {}, [h('a', { href: 'https://github.com/quran/quran_android', target: '_blank', rel: 'noopener', text: 'Quran for Android (المشروع الأصلي)' })]),
        h('li', {}, [h('a', { href: 'https://github.com/fawazahmed0/quran-api', target: '_blank', rel: 'noopener', text: 'quran-api — النص العثماني والترجمات والتفسير' })]),
        h('li', {}, [h('a', { href: 'https://github.com/sufone/medina-mushaf', target: '_blank', rel: 'noopener', text: 'medina-mushaf — صور صفحات المصحف' })]),
        h('li', {}, [h('a', { href: 'https://everyayah.com', target: '_blank', rel: 'noopener', text: 'everyayah.com — التلاوات' })]),
        h('li', {}, [h('a', { href: './docs.html?f=DATA_SOURCES.md', target: '_blank', rel: 'noopener', text: 'توثيق مصادر البيانات والرخص' })]),
        h('li', {}, [h('a', { href: './docs.html?f=DEPLOY-GITHUB-PAGES.md', target: '_blank', rel: 'noopener', text: 'طريقة النشر على GitHub Pages' })]),
      ]),
      h('div', { class: 'card__actions' }, [resetButton]),
      h('p', { class: 'field__hint', text: `الإعدادات الافتراضية: المظهر ${DEFAULT_SETTINGS.theme} · الخط ${toArabicDigits(DEFAULT_SETTINGS.fontSize)}` }),
    ]),
  );

  return container;
}
