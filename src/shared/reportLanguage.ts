import type { Locale } from "../i18n";

/**
 * The languages a bought dossier can be written in.
 *
 * Separate from the interface's locale list on purpose. The interface language
 * is a property of the reader's browser; the report language is a term of the
 * sale — the document a client files, forwards to their lawyer, or hands to an
 * auditor. A buyer reading the English sales page may still need a German
 * dossier, so the two are asked and answered independently.
 *
 * The list is written out here rather than derived from `LOCALES` because this
 * module is imported by the order functions, which run on their own host: they
 * have no business pulling in four dictionaries to answer "is `de` a language
 * this shop sells". A test holds the two lists equal, so a language added to
 * one and not the other fails the build rather than selling a report the
 * engine cannot print.
 */
export const REPORT_LANGUAGES = [
  "en",
  "tr",
  "de",
  "fr",
] as const satisfies readonly Locale[];

export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

/**
 * Whether a value names a language this shop can deliver.
 *
 * Deliberately exact — `DE`, `de-DE` and `deutsch` are all refused. The value
 * is written into a payment session's metadata and read back by the operator
 * who prints the dossier; a near-miss that got through would be a report in a
 * language nobody chose, discovered after the money moved.
 */
export function isReportLanguage(value: unknown): value is ReportLanguage {
  return (
    typeof value === "string" &&
    (REPORT_LANGUAGES as readonly string[]).includes(value)
  );
}

/**
 * The language in English, for the one reader who is never the customer: the
 * operator's order mail. The sales page prints the native names from `LOCALES`
 * ("Türkçe", "Deutsch"), which is the right thing for a chooser and the wrong
 * thing for an inbox that is otherwise in English.
 */
const NAMES: Record<ReportLanguage, string> = {
  en: "English",
  tr: "Turkish",
  de: "German",
  fr: "French",
};

/** What a report asked for — English when nothing usable was asked for. */
export function reportLanguageName(value: unknown): string {
  return isReportLanguage(value) ? NAMES[value] : NAMES.en;
}
