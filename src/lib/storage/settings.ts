import type { ReaderSettings, ReaderTheme, ReadingMode } from '../../types/epub';
import { type StoredSettingsRecord, dbGet, dbPut } from './db';

const SETTINGS_KEY = 'reader-settings';
const LOCAL_STORAGE_KEY = 'epub-reader:settings';

const VALID_THEMES: ReadonlySet<ReaderTheme> = new Set(['light', 'sepia', 'mint', 'dark']);
const VALID_MODES: ReadonlySet<ReadingMode> = new Set(['scrolled', 'paginated']);

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  fontFamily: '"Noto Serif SC", "Source Han Serif SC", Georgia, serif',
  fontSize: 18,
  lineHeight: 1.75,
  pageWidth: 740,
  readingMode: 'scrolled',
};

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

export function normalizeReaderSettings(partial?: Partial<ReaderSettings> | null): ReaderSettings {
  const input = partial ?? {};
  return {
    theme: VALID_THEMES.has(input.theme as ReaderTheme)
      ? (input.theme as ReaderTheme)
      : DEFAULT_READER_SETTINGS.theme,
    fontFamily:
      typeof input.fontFamily === 'string' && input.fontFamily.trim()
        ? input.fontFamily.trim()
        : DEFAULT_READER_SETTINGS.fontFamily,
    fontSize: clampNumber(input.fontSize, DEFAULT_READER_SETTINGS.fontSize, 12, 36),
    lineHeight: Number(
      clampNumber(input.lineHeight, DEFAULT_READER_SETTINGS.lineHeight, 1.2, 2.6).toFixed(2),
    ),
    pageWidth: Math.round(
      clampNumber(input.pageWidth, DEFAULT_READER_SETTINGS.pageWidth, 480, 1200),
    ),
    readingMode: VALID_MODES.has(input.readingMode as ReadingMode)
      ? (input.readingMode as ReadingMode)
      : DEFAULT_READER_SETTINGS.readingMode,
  };
}

function readSettingsFromLocalStorage(): Partial<ReaderSettings> | null {
  try {
    if (typeof globalThis === 'undefined' || !globalThis.localStorage) {
      return null;
    }
    const raw = globalThis.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as Partial<ReaderSettings>;
  } catch {
    return null;
  }
}

function writeSettingsToLocalStorage(settings: ReaderSettings): void {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore localStorage quota/access errors
  }
}

/**
 * Synchronously reads cached reader settings from localStorage (falling back to defaults)
 * for instant UI initialization before IndexedDB resolves.
 */
export function getReaderSettingsSync(): ReaderSettings {
  return normalizeReaderSettings(readSettingsFromLocalStorage());
}

/**
 * Reads persisted reader settings from IndexedDB, falling back to localStorage/defaults.
 */
export async function getReaderSettings(): Promise<ReaderSettings> {
  const stored = await dbGet<StoredSettingsRecord<ReaderSettings>>('settings', SETTINGS_KEY);
  if (stored?.value) {
    const normalized = normalizeReaderSettings(stored.value);
    writeSettingsToLocalStorage(normalized);
    return normalized;
  }
  const fromLocal = readSettingsFromLocalStorage();
  if (fromLocal) {
    const normalized = normalizeReaderSettings(fromLocal);
    await dbPut<StoredSettingsRecord<ReaderSettings>>('settings', {
      key: SETTINGS_KEY,
      value: normalized,
      updatedAt: Date.now(),
    });
    return normalized;
  }
  return { ...DEFAULT_READER_SETTINGS };
}

/**
 * Merges and persists reader settings to both IndexedDB and localStorage.
 */
export async function saveReaderSettings(
  patch: Partial<ReaderSettings>,
): Promise<ReaderSettings> {
  const current = await getReaderSettings();
  const next = normalizeReaderSettings({ ...current, ...patch });
  writeSettingsToLocalStorage(next);
  await dbPut<StoredSettingsRecord<ReaderSettings>>('settings', {
    key: SETTINGS_KEY,
    value: next,
    updatedAt: Date.now(),
  });
  return next;
}

export async function resetReaderSettings(): Promise<ReaderSettings> {
  const defaults = { ...DEFAULT_READER_SETTINGS };
  writeSettingsToLocalStorage(defaults);
  await dbPut<StoredSettingsRecord<ReaderSettings>>('settings', {
    key: SETTINGS_KEY,
    value: defaults,
    updatedAt: Date.now(),
  });
  return defaults;
}
