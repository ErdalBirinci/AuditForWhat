import { LOCALES, type Locale } from "../i18n";

/**
 * The reader's language, as a stored fact rather than a React state.
 *
 * Split out of `useLocale` because the promise being made here — pick Türkçe
 * once, and the next page load is still in Turkish — is a property of two
 * storage calls, not of a hook. A hook can only be exercised by rendering it,
 * and this project's tests run under `node:test` with no DOM; keeping the
 * contract in a plain function is what lets a test hold it.
 *
 * The key is spelled out and asserted in the test: renaming it would silently
 * forget every reader's choice, which is the kind of change that looks like a
 * refactor and behaves like a reset.
 */

/** Shared by the console and the sales page, deliberately: one choice, both. */
export const LOCALE_KEY = "cw_locale";

/** The part of `Storage` this needs. `localStorage` satisfies it structurally. */
export interface LocaleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale.id === value);
}

/**
 * The language this reader should get, in order of how strongly they said it:
 * what they chose last time, then what their browser asks for, then English.
 *
 * The stored choice wins over the navigator because a reader who picked one and
 * then used a machine configured differently has still expressed a preference;
 * re-deriving it on every load makes the language appear to change on its own.
 *
 * Never throws. Storage is unavailable in private modes and can be blocked by
 * policy, and a preference that cannot be read is a worse reason to fail the
 * page than to fall back to the browser's language.
 */
export function readLocale(
  storage: LocaleStorage | null | undefined,
  browserLanguage: string | null | undefined,
): Locale {
  try {
    const stored = storage?.getItem(LOCALE_KEY) ?? null;
    // Only a locale this build actually has: an older deployment's value, or a
    // hand-edited one, must not leave the interface rendering empty keys.
    if (isLocale(stored)) return stored;
  } catch {
    /* storage refused to be read */
  }

  const base = (browserLanguage ?? "").slice(0, 2).toLowerCase();
  return isLocale(base) ? base : "en";
}

/**
 * Remember the choice for the next load. Returns whether it was written, so a
 * caller can tell the difference between "stored" and "this browsing session
 * only" without having to guess from the absence of an exception.
 */
export function storeLocale(
  storage: LocaleStorage | null | undefined,
  locale: Locale,
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(LOCALE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}
