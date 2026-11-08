/**
 * Audio playback — web counterpart of `feature:audio` + `feature:audiobar`.
 *
 * Per-ayah files come from everyayah.com, laid out as
 * `{folder}/{sss}{aaa}.mp3` with zero-padded 3-digit surah and ayah numbers.
 *
 * Every folder name below was verified against the live directory listing at
 * <https://everyayah.com/data/> — a wrong folder silently produces 404s, which
 * is exactly the bug this list was corrected for.
 *
 * Continuous surah playback is produced by queueing the ayah files (the Android
 * app calls this "gapped" mode), so no separate gapless mirror is required.
 */
import { getSurah } from './surahs.js';

export const EVERYAYAH_BASE = 'https://everyayah.com/data';

/** Rate used for memorisation when the selected reciter is not a teacher. */
export const MEMORIZATION_RATE = 0.75;

export const MIN_RATE = 0.5;
export const MAX_RATE = 1.5;

/**
 * @typedef {{id:string, name:string, folder:string,
 *   style:'murattal'|'mujawwad'|'muallim', defaultRate:number, teaching?:boolean}} Reciter
 */

/**
 * Curated list of well-known reciters. `style` groups them in the UI and
 * `defaultRate` is the playback speed that suits that particular recitation —
 * changing the reciter therefore changes the speed automatically.
 * @type {Reciter[]}
 */
export const RECITERS = [
  // ---------------------------------------------------------------- مرتّل
  { id: 'alafasy', name: 'مشاري راشد العفاسي', folder: 'Alafasy_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'husary', name: 'محمود خليل الحصري', folder: 'Husary_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'minshawi', name: 'محمد صديق المنشاوي', folder: 'Minshawy_Murattal_128kbps', style: 'murattal', defaultRate: 0.95 },
  { id: 'abdulbasit', name: 'عبد الباسط عبد الصمد', folder: 'Abdul_Basit_Murattal_192kbps', style: 'murattal', defaultRate: 1 },
  { id: 'sudais', name: 'عبد الرحمن السديس', folder: 'Abdurrahmaan_As-Sudais_192kbps', style: 'murattal', defaultRate: 1.05 },
  { id: 'shuraym', name: 'سعود الشريم', folder: 'Saood_ash-Shuraym_128kbps', style: 'murattal', defaultRate: 1.05 },
  { id: 'maher', name: 'ماهر المعيقلي', folder: 'MaherAlMuaiqly128kbps', style: 'murattal', defaultRate: 0.95 },
  { id: 'ghamadi', name: 'سعد الغامدي', folder: 'Ghamadi_40kbps', style: 'murattal', defaultRate: 1 },
  { id: 'ajamy', name: 'أحمد بن علي العجمي', folder: 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net', style: 'murattal', defaultRate: 1 },
  { id: 'shaatree', name: 'أبو بكر الشاطري', folder: 'Abu_Bakr_Ash-Shaatree_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'hudhaify', name: 'علي بن عبد الرحمن الحذيفي', folder: 'Hudhaify_128kbps', style: 'murattal', defaultRate: 0.95 },
  { id: 'dussary', name: 'ياسر الدوسري', folder: 'Yasser_Ad-Dussary_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'qatami', name: 'ناصر القطامي', folder: 'Nasser_Alqatami_128kbps', style: 'murattal', defaultRate: 0.95 },
  { id: 'ayyoub', name: 'محمد أيوب', folder: 'Muhammad_Ayyoub_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'tablawy', name: 'محمد محمود الطبلاوي', folder: 'Mohammad_al_Tablaway_128kbps', style: 'murattal', defaultRate: 1 },
  { id: 'banna', name: 'محمود علي البنا', folder: 'mahmoud_ali_al_banna_32kbps', style: 'murattal', defaultRate: 0.95 },
  // ---------------------------------------------------------------- مجوّد
  { id: 'abdulbasit-mujawwad', name: 'عبد الباسط عبد الصمد (مجوّد)', folder: 'Abdul_Basit_Mujawwad_128kbps', style: 'mujawwad', defaultRate: 0.9 },
  { id: 'ismail', name: 'مصطفى إسماعيل', folder: 'Mustafa_Ismail_48kbps', style: 'mujawwad', defaultRate: 0.9 },
  // ------------------------------------------- المصحف المعلّم (للحفظ)
  { id: 'husary-muallim', name: 'الحصري — المصحف المعلّم (للحفظ)', folder: 'Husary_Muallim_128kbps', style: 'muallim', defaultRate: 0.75, teaching: true },
  { id: 'minshawi-muallim', name: 'المنشاوي — المصحف المعلّم (للحفظ)', folder: 'Minshawy_Teacher_128kbps', style: 'muallim', defaultRate: 0.75, teaching: true },
];

export const DEFAULT_RECITER_ID = 'alafasy';

/** Arabic labels for the reciter groups. */
export const STYLE_LABELS = {
  murattal: 'مرتّل',
  mujawwad: 'مجوّد',
  muallim: 'المصحف المعلّم — للحفظ',
};

/** @param {string} id */
export function getReciter(id) {
  return RECITERS.find((reciter) => reciter.id === id) ?? RECITERS[0];
}

/** Playback speed that suits this reciter's recitation. @param {string} id */
export function getReciterRate(id) {
  return getReciter(id).defaultRate;
}

/** @param {string} id */
export function isTeachingReciter(id) {
  return getReciter(id).teaching === true;
}

/** @param {number} value */
export function clampRate(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(number * 100) / 100));
}

/**
 * The effective playback speed.
 *
 *  * `manual` — the user pinned a speed, so honour it for every reciter.
 *  * memorisation mode — slow down regardless of the chosen reciter.
 *  * otherwise — follow the reciter, so switching reciter switches the speed.
 *
 * Pure and exported so it can be unit-tested without a browser.
 *
 * @param {{rateMode?:string, playbackRate?:number, memorizationMode?:boolean}} settings
 * @param {string} reciterId
 */
export function resolveRate(settings, reciterId) {
  if (settings?.rateMode === 'manual') return clampRate(settings.playbackRate ?? 1);
  if (settings?.memorizationMode) return MEMORIZATION_RATE;
  return clampRate(getReciterRate(reciterId));
}

/** @param {number} value @param {number} [width] */
export function padNumber(value, width = 3) {
  return String(Math.max(0, Math.trunc(value))).padStart(width, '0');
}

/**
 * @param {string} reciterId
 * @param {number} surah 1..114
 * @param {number} ayah 1..ayahCount
 * @param {{baseUrl?: string}} [options]
 */
export function buildAyahUrl(reciterId, surah, ayah, options = {}) {
  const reciter = getReciter(reciterId);
  const baseUrl = options.baseUrl ?? EVERYAYAH_BASE;
  return `${baseUrl}/${reciter.folder}/${padNumber(surah)}${padNumber(ayah)}.mp3`;
}

/**
 * Next position in a surah, honouring the "continue to the next surah" flag.
 * @param {{surah:number, ayah:number}} position
 * @param {{repeat?: 'off'|'one'|'all'}} [options]
 * @returns {{surah:number, ayah:number}|null} `null` when playback should stop
 */
export function nextAyah(position, options = {}) {
  const { repeat = 'off' } = options;
  if (repeat === 'one') return { ...position };
  const surah = getSurah(position.surah);
  if (!surah) return null;
  if (position.ayah < surah.ayahCount) return { surah: position.surah, ayah: position.ayah + 1 };
  if (repeat === 'all') {
    const nextSurah = position.surah < 114 ? position.surah + 1 : 1;
    return { surah: nextSurah, ayah: 1 };
  }
  return null;
}

/**
 * Previous position in a surah. Moving back from ayah 1 crosses into the
 * previous surah, as a reader would expect.
 * @param {{surah:number, ayah:number}} position
 */
export function previousAyah(position) {
  if (position.ayah > 1) return { surah: position.surah, ayah: position.ayah - 1 };
  if (position.surah > 1) {
    const previous = getSurah(position.surah - 1);
    if (previous) return { surah: previous.number, ayah: previous.ayahCount };
  }
  return { surah: position.surah, ayah: 1 };
}

/**
 * Decide what happens when an ayah finishes.
 *
 * @param {{memorization:boolean, repeatCount:number, repeatIndex:number,
 *   surah:number, ayah:number}} state
 * @returns {{action:'repeat'}|{action:'advance'}|{action:'stop'}}
 */
export function nextAction(state) {
  if (state.memorization && state.repeatIndex < state.repeatCount) return { action: 'repeat' };
  const target = nextAyah({ surah: state.surah, ayah: state.ayah }, { repeat: state.surahRepeat ? 'all' : 'off' });
  return target ? { action: 'advance' } : { action: 'stop' };
}

/**
 * The player is a thin wrapper around a single `HTMLAudioElement`. The element
 * is injectable so the queue logic can be exercised without a browser.
 *
 * @param {{audio?: any, store?: any, baseUrl?: string,
 *   onState?: (state:any) => void}} [options]
 */
export function createAudioPlayer(options = {}) {
  const store = options.store ?? null;
  const audio = options.audio ?? (typeof Audio !== 'undefined' ? new Audio() : null);
  const baseUrl = options.baseUrl ?? EVERYAYAH_BASE;
  /** @type {Set<(state:any)=>void>} */
  const listeners = new Set();

  const settings = () => ({
    reciterId: store?.getSetting('reciterId') ?? DEFAULT_RECITER_ID,
    rateMode: store?.getSetting('rateMode') ?? 'auto',
    playbackRate: store?.getSetting('playbackRate') ?? 1,
    memorizationMode: store?.getSetting('memorizationMode') ?? false,
    ayahRepeatCount: store?.getSetting('ayahRepeatCount') ?? 3,
    surahRepeat: store?.getSetting('surahRepeat') ?? false,
  });

  const initial = settings();

  /** @type {{playing:boolean, loading:boolean, surah:number, ayah:number,
   *   reciterId:string, rate:number, rateMode:string, memorization:boolean,
   *   repeatCount:number, repeatIndex:number, surahRepeat:boolean, error:string|null}} */
  let state = {
    playing: false,
    loading: false,
    surah: 0,
    ayah: 0,
    reciterId: initial.reciterId,
    rate: resolveRate(initial, initial.reciterId),
    rateMode: initial.rateMode,
    memorization: initial.memorizationMode,
    repeatCount: initial.ayahRepeatCount,
    repeatIndex: 1,
    surahRepeat: initial.surahRepeat,
    error: null,
  };

  function publish(patch = {}) {
    state = { ...state, ...patch };
    if ('rate' in patch) applyRate();
    for (const listener of listeners) listener({ ...state });
    options.onState?.({ ...state });
  }

  function applyRate() {
    if (audio) audio.playbackRate = state.rate;
  }

  function attach() {
    if (!audio || audio.__quranWired) return;
    audio.__quranWired = true;
    audio.addEventListener?.('ended', handleEnded);
    audio.addEventListener?.('play', () => {
      // Some browsers reset playbackRate when a new source starts.
      applyRate();
      publish({ playing: true, loading: false });
    });
    audio.addEventListener?.('pause', () => publish({ playing: false }));
    audio.addEventListener?.('waiting', () => publish({ loading: true }));
    audio.addEventListener?.('playing', () => publish({ loading: false, playing: true }));
    audio.addEventListener?.('error', () => {
      publish({ playing: false, loading: false, error: 'تعذّر تشغيل التلاوة — تحقّق من الاتصال' });
    });
  }

  /** @param {number} surah @param {number} ayah */
  function load(surah, ayah) {
    if (!audio) return;
    audio.src = buildAyahUrl(state.reciterId, surah, ayah, { baseUrl });
    applyRate();
    audio.load?.();
  }

  /** Memorisation repeats the same ayah in place. */
  function handleEnded() {
    const decision = nextAction({ ...state, surahRepeat: state.surahRepeat });
    if (decision.action === 'repeat') {
      publish({ repeatIndex: state.repeatIndex + 1, loading: true });
      load(state.surah, state.ayah);
      audio?.play?.();
      return;
    }
    if (decision.action === 'stop') {
      publish({ playing: false, repeatIndex: 1 });
      return;
    }
    advance(1);
  }

  /** @param {number} delta +1 / -1 */
  function advance(delta) {
    const position = { surah: state.surah, ayah: state.ayah };
    const target =
      delta > 0
        ? nextAyah(position, { repeat: state.surahRepeat ? 'all' : 'off' })
        : previousAyah(position);
    if (!target) {
      publish({ playing: false });
      return;
    }
    play(target.surah, target.ayah);
  }

  /** @param {number} surah @param {number} ayah */
  function play(surah, ayah) {
    const surahMeta = getSurah(surah);
    if (!surahMeta || ayah < 1 || ayah > surahMeta.ayahCount) {
      publish({ error: 'موضع تلاوة غير صحيح', playing: false });
      return;
    }
    publish({ surah, ayah, repeatIndex: 1, error: null, loading: true });
    load(surah, ayah);
    const result = audio?.play?.();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {
        // Autoplay policies reject silently on first interaction; surface it.
        publish({ playing: false, loading: false, error: 'اضغط على زر التشغيل للسماح بالصوت' });
      });
    }
  }

  attach();

  return {
    /** @param {(state:any) => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...state });
      return () => listeners.delete(listener);
    },
    getState() {
      return { ...state };
    },

    /** Play one ayah (does not change the mode). */
    playAyah(surah, ayah) {
      play(surah, ayah);
    },

    /** Start continuous playback of a surah from `ayah`. */
    playSurah(surah, ayah = 1) {
      play(surah, ayah);
    },

    /** Re-read every audio-related setting and apply what changed. */
    syncSettings() {
      const next = settings();
      const wasPlaying = state.playing;
      publish({
        reciterId: next.reciterId,
        rateMode: next.rateMode,
        rate: resolveRate(next, next.reciterId),
        memorization: next.memorizationMode,
        repeatCount: next.ayahRepeatCount,
        surahRepeat: next.surahRepeat,
      });
      if (wasPlaying && state.surah) {
        // A different reciter means a different file for the same ayah.
        load(state.surah, state.ayah);
        audio?.play?.();
      }
    },

    /** @param {string} reciterId */
    setReciter(reciterId) {
      const reciter = getReciter(reciterId);
      store?.setSetting('reciterId', reciter.id);
      const next = settings();
      publish({
        reciterId: reciter.id,
        rate: resolveRate(next, reciter.id),
        repeatIndex: 1,
      });
      if (state.surah) {
        load(state.surah, state.ayah);
        if (state.playing) audio?.play?.();
      }
      return reciter;
    },

    /**
     * Pin a playback speed manually (switches the setting to manual mode).
     * @param {number|null} rate `null` returns to "follow the reciter".
     */
    setRate(rate) {
      if (rate == null) {
        store?.setSetting('rateMode', 'auto');
        const next = settings();
        publish({ rateMode: 'auto', rate: resolveRate(next, state.reciterId) });
        return state.rate;
      }
      const value = clampRate(rate);
      store?.setSetting('rateMode', 'manual');
      store?.setSetting('playbackRate', value);
      publish({ rateMode: 'manual', rate: value });
      return value;
    },

    /** @param {boolean} enabled */
    setMemorization(enabled) {
      store?.setSetting('memorizationMode', enabled);
      const next = settings();
      publish({ memorization: enabled, rate: resolveRate(next, state.reciterId), repeatIndex: 1 });
      return enabled;
    },

    /** @param {number} count how many times each ayah is repeated (1 = off) */
    setRepeatCount(count) {
      const value = Math.min(10, Math.max(1, Math.trunc(Number(count) || 1)));
      store?.setSetting('ayahRepeatCount', value);
      publish({ repeatCount: value, repeatIndex: 1 });
      return value;
    },

    toggle() {
      if (!audio) return;
      if (!state.surah) return;
      if (state.playing) audio.pause?.();
      else audio.play?.();
    },

    next() {
      advance(1);
    },

    previous() {
      advance(-1);
    },

    stop() {
      if (!audio) return;
      audio.pause?.();
      audio.removeAttribute?.('src');
      publish({ playing: false, loading: false, error: null, repeatIndex: 1 });
    },

    /** @param {number} value seconds */
    seek(value) {
      if (!audio || !Number.isFinite(value)) return;
      audio.currentTime = value;
      publish({});
    },

    get duration() {
      return audio?.duration ?? 0;
    },

    get currentTime() {
      return audio?.currentTime ?? 0;
    },

    get element() {
      return audio;
    },
  };
}
