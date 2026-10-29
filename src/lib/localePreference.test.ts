import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LOCALE_KEY,
  readLocale,
  storeLocale,
  type LocaleStorage,
} from "./localePreference.js";

/**
 * A storage that behaves like `localStorage` inside one browser profile.
 *
 * The reload this file is about is not simulated by re-importing a module: it
 * is exactly "the page is gone, the storage is not". So each test keeps one
 * store across the write and the read that follows it, which is the only state
 * a reload preserves — and the only state this function is allowed to rely on.
 */
function browser(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial));
  const storage: LocaleStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
  return { storage, entries };
}

test("a chosen language is still there after the page reloads", () => {
  const { storage } = browser();
  assert.equal(storeLocale(storage, "tr"), true);

  // The next load: a fresh read against the same storage, with a browser that
  // would otherwise ask for German.
  assert.equal(readLocale(storage, "de-DE"), "tr");
});

test("the choice outranks the browser's language on every later load", () => {
  const { storage } = browser();
  storeLocale(storage, "en");
  assert.equal(readLocale(storage, "tr-TR"), "en");
  assert.equal(readLocale(storage, "fr-FR"), "en");
});

test("with nothing stored, the browser's language decides", () => {
  const { storage } = browser();
  assert.equal(readLocale(storage, "tr-TR"), "tr");
  assert.equal(readLocale(storage, "de"), "de");
});

test("a browser language this build does not carry falls back to English", () => {
  const { storage } = browser();
  assert.equal(readLocale(storage, "ja-JP"), "en");
  assert.equal(readLocale(storage, ""), "en");
});

test("a stored value this build cannot render is ignored, not printed", () => {
  const { storage } = browser({ [LOCALE_KEY]: "xx" });
  // An older deployment's code, or a hand-edited value, must not leave the
  // interface looking up keys that do not exist.
  assert.equal(readLocale(storage, "de-DE"), "de");
});

test("storage that refuses the write says so, and the page still opens", () => {
  const storage: LocaleStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  assert.equal(storeLocale(storage, "tr"), false);
  assert.equal(readLocale(storage, "tr-TR"), "tr");
});

test("storage that cannot be read falls back rather than failing the page", () => {
  const storage: LocaleStorage = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => undefined,
  };
  assert.equal(readLocale(storage, "de-DE"), "de");
});

test("a missing storage is not an exception", () => {
  assert.equal(storeLocale(null, "de"), false);
  assert.equal(readLocale(undefined, "tr"), "tr");
});

/**
 * The console and the sales page read one key. Renaming it would silently
 * forget every reader's choice — a change that looks like a tidy-up and
 * behaves like a reset — so the name is asserted rather than assumed.
 */
test("the key is the one the console and the sales page share", () => {
  assert.equal(LOCALE_KEY, "cw_locale");
});
