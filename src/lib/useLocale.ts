import { useCallback, useEffect, useState } from "react";
import { LOCALES, type Locale } from "../i18n";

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
 * Three sources, in order: what the reader chose before, what their browser
 * says they read, then English. The choice wins over the navigator because a
 * reader who picked one and then visited a machine configured differently has
 * still expressed a preference, and re-deriving it every time makes the
 * language appear to change on its own.
 */
export function useLocale(): [Locale, (next: Locale) => void] {
  const [locale, setLocale] = useState<Locale>(() => {
    if (typeof window === "undefined") return "en";
    const stored = window.localStorage.getItem("cw_locale");
    if (stored && LOCALES.some((l) => l.id === stored)) return stored as Locale;
    const navigatorLocale = window.navigator.language.slice(0, 2);
    return LOCALES.some((l) => l.id === navigatorLocale) ? (navigatorLocale as Locale) : "en";
  });

  const update = useCallback((next: Locale) => {
    setLocale(next);
    try {
      window.localStorage.setItem("cw_locale", next);
      document.documentElement.lang = next;
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return [locale, update];
}
