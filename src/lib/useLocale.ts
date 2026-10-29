import { useCallback, useEffect, useState } from "react";
import type { Locale } from "../i18n";
import { readLocale, storeLocale } from "./localePreference";

/**
 * The reader's language: stored, honoured, and reflected onto the document.
 *
 * Extracted from the auditor into its own module because the sales page now
 * reads in the same four languages, and two copies of this would be the exact
 * thing the project audits for — worse, they would drift in the one place
 * drift is visible: a visitor who sets Türkçe on the landing page and then
 * opens the report to find it in English because the two implementations
 * read different storage keys.
 *
 * The two storage calls live in `localePreference`, where they can be tested
 * without rendering anything: a preference that survives a reload is the one
 * promise this hook has to keep, and it was previously unverifiable.
 *
 * Three sources, in order: what the reader chose before, what their browser
 * says they read, then English. The choice wins over the navigator because a
 * reader who picked one and then visited a machine configured differently has
 * still expressed a preference, and re-deriving it every time makes the
 * language appear to change on its own.
 */
export function useLocale(): [Locale, (next: Locale) => void] {
  const [locale, setLocale] = useState<Locale>(() => {
    if (typeof window === "undefined") return "en";
    return readLocale(window.localStorage, window.navigator.language);
  });

  const update = useCallback((next: Locale) => {
    setLocale(next);
    if (typeof window !== "undefined") {
      // The document's language is set even where storage refuses the write:
      // a screen reader and a translator are owed the right answer either way.
      document.documentElement.lang = next;
      storeLocale(window.localStorage, next);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return [locale, update];
}
