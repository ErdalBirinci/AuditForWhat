import type { Locale } from "../i18n";

/**
 * What kind of business is being audited.
 *
 * Asked at checkout because it changes what the dossier has to say: a clinic,
 * a bank and a shop are read against different instruments even on the same
 * hosting, and an audit that guesses the sector guesses the annexes with it.
 * The operator gets the answer in the metadata and in the order mail, so the
 * report is written for the business that paid for it.
 *
 * The list is fixed rather than free text. Free text would be a hundred
 * spellings of "e-commerce" and no way to know which annexes a spelling meant;
 * `other` exists so that a business outside the list is still answered instead
 * of forced into a wrong row.
 *
 * Labels live here rather than in the interface dictionaries for the same
 * reason the code list does: the ids are read by the order functions, which
 * have no dictionaries, and a sector whose name lives in only one of the two
 * places is a sector that shows up as a raw id in somebody's inbox. A test
 * holds every locale's labels complete.
 */
export const SECTORS = [
  "ecommerce",
  "saas",
  "finance",
  "health",
  "food",
  "travel",
  "education",
  "realestate",
  "agency",
  "industry",
  "nonprofit",
  "other",
] as const;

export type Sector = (typeof SECTORS)[number];

const LABELS: Record<Sector, Record<Locale, string>> = {
  ecommerce: {
    en: "Online retail and marketplaces",
    tr: "E-ticaret ve pazar yerleri",
    de: "Online-Handel und Marktplätze",
    fr: "Commerce en ligne et places de marché",
  },
  saas: {
    en: "Software, SaaS and apps",
    tr: "Yazılım, SaaS ve uygulamalar",
    de: "Software, SaaS und Apps",
    fr: "Logiciels, SaaS et applications",
  },
  finance: {
    en: "Finance, insurance and payments",
    tr: "Finans, sigorta ve ödeme",
    de: "Finanzen, Versicherung und Zahlungsverkehr",
    fr: "Finance, assurance et paiements",
  },
  health: {
    en: "Health, clinics and pharmacies",
    tr: "Sağlık, klinikler ve eczaneler",
    de: "Gesundheit, Praxen und Apotheken",
    fr: "Santé, cabinets et pharmacies",
  },
  food: {
    en: "Food, restaurants and hotels",
    tr: "Gıda, restoran ve otel",
    de: "Gastronomie, Lebensmittel und Hotels",
    fr: "Restauration, alimentation et hôtellerie",
  },
  travel: {
    en: "Travel and mobility",
    tr: "Seyahat ve ulaşım",
    de: "Reisen und Mobilität",
    fr: "Voyage et mobilité",
  },
  education: {
    en: "Education and training",
    tr: "Eğitim ve öğretim",
    de: "Bildung und Weiterbildung",
    fr: "Éducation et formation",
  },
  realestate: {
    en: "Real estate and construction",
    tr: "Gayrimenkul ve inşaat",
    de: "Immobilien und Bauen",
    fr: "Immobilier et construction",
  },
  agency: {
    en: "Agency, marketing and media",
    tr: "Ajans, pazarlama ve medya",
    de: "Agentur, Marketing und Medien",
    fr: "Agence, marketing et médias",
  },
  industry: {
    en: "Industry, logistics and manufacturing",
    tr: "Sanayi, lojistik ve üretim",
    de: "Industrie, Logistik und Produktion",
    fr: "Industrie, logistique et production",
  },
  nonprofit: {
    en: "Non-profit and public bodies",
    tr: "Kâr amacı gütmeyen kuruluşlar ve kamu",
    de: "Non-Profit und öffentliche Stellen",
    fr: "Associations et organismes publics",
  },
  other: {
    en: "Other",
    tr: "Diğer",
    de: "Andere",
    fr: "Autre",
  },
};

/**
 * Whether a value names a sector this shop sells. Exact, like the report
 * language check: the value is written into a payment session's metadata and
 * read by the person writing the report, so a near miss that got through would
 * be an annex selected from a typo.
 */
export function isSector(value: unknown): value is Sector {
  return (
    typeof value === "string" && (SECTORS as readonly string[]).includes(value)
  );
}

/** The sector's name in the reader's language — English when there is no id. */
export function sectorLabel(value: unknown, locale: Locale = "en"): string {
  if (!isSector(value)) return "";
  return LABELS[value][locale];
}

/**
 * The sector in English, for the operator's order mail, whose other lines are
 * English. Same reasoning as `reportLanguageName`: the buyer's chooser speaks
 * their language, the inbox that acts on the answer does not.
 */
export function sectorName(value: unknown): string {
  return isSector(value) ? LABELS[value].en : "not stated";
}
