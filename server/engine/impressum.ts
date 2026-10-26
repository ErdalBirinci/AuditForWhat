import type { ImpressumObservation } from "../types.js";
import type { PageArtifact } from "./crawler.js";

const IMPRESSUM_LINK =
  /(impressum|imprint|legal\s*notice|aviso\s*legal|notice\s*l[ée]gal|colo[ff]on|bilgilendirme|kvk|yasal\s*(?:bilgi|bildirim)|legal\s*information|about\s*us\s*\/?\s*legal)/i;

const ENTITY_FORMS =
  /\b(GmbH|GmbH\s*&\s*Co\.\s*KG|AG|UG\s*\(haftungsbeschr[üu]nkt\)|mbH|KG|OHG|SE\s*&\s*Co\.\s*KG|SE|e\.K\.|Stiftung|eingetragener\s*Verein|e\.V\.|Gbr|PartG|LLC|Inc\.|Corp\.|Ltd\.|Limited|S\.A\.|S\.R\.O\.|B\.V\.|N\.V\.|Pte\.?\s*Ltd\.|Sdn\.?\s*Bhd\.|K\.K\.|株式会社)\b/i;

/** German and Austrian postal codes, and the broader European street+PLZ shape. */
const ADDRESS_DE =
  /\b(?:[A-ZÄÖÜ][a-zäöüßé-]+(?:\s[A-ZÄÖÜ][a-zäöüßé-]+){0,3})\s+\d{1,4}[a-z]?\s*,?\s*\d{4,5}\s+(?:Berlin|Hamburg|M[üu]nchen|Muenchen|K[öo]ln|Koeln|Frankfurt|Stuttgart|D[üu]sseldorf|Duesseldorf|Leipzig|Dortmund|Essen|Bremen|Dresden|Hannover|N[üu]rnberg|Nuernberg|Bochum|Wuppertal|Bielefeld|Bonn|M[üu]lheim|Muelheim|Karlsruhe|Mannheim|Augsburg|Wiesbaden|Salzburg|Wien|Linz|Graz|Innsbruck|[A-ZÄÖÜ][A-Za-zÄÖÜäöüßé-]+)/;
const ADDRESS_GENERIC =
  /\b\d{1,4}\s+[A-Za-zÀ-ÿäöüéèá-ž'’.-]+(?:\s[A-Za-zÀ-ÿäöüéèá-ž'’.-]+){0,4},?\s*(?:[A-Z]{2}\s*)?\d{4,6}\s+[A-Za-zÀ-ÿäöüéèà-ž'’.-]+(?:\s[A-Za-zÀ-ÿäöüéèá-ž'’.-]+){0,3}\b/;

const PHONE = /(?:tel(?:efon)?\.?:?|phone)\s*[:+]?[\s0-9()/-]{7,20}/i;
const PHONE_TEL_HREF = /href\s*=\s*["']tel:/i;
const EMAIL_HREF = /href\s*=\s*["']mailto:/i;
const REGISTER =
  /\b(HRB|HRA|VR|Registernummer|Handelsregister|register\s*of\s*companies|K[öo]merzgericht|commercial\s*register|SIREN|SIRET|KVK|NIP|CIN|ACN|UEN)\b/i;
const VAT =
  /\b(VAT[-\s]?ID|USt[-\s]?IdNr\.?|Umsatzsteuer[-\s]?identifikationsnummer|Tax[-\s]?ID|NIP|MwSt[-\s]?Nr)\b[^A-Za-z0-9]{0,10}([A-Z]{2}\d{8,12}|\d{9,14})?/i;
const REPRESENTATION =
  /\b(Gesch[äa]ftsf[üu]hrer|Vorstand|Vertretungsberechtigt|Managing\s*Director|Represented\s*by|Legal\s*Representative|Procureur|Administrator|Direksi|代表者|Y[öo]netim\s*Kurulu)\b/i;

export interface ImpressumInput {
  /** All crawled pages, plus any extra legal page the orchestrator fetched. */
  pages: PageArtifact[];
}

export function analyseImpressum(input: ImpressumInput): ImpressumObservation {
  const pages = input.pages;
  const primary = pages[0];

  // Find the strongest candidate legal-notice page among everything fetched.
  let candidate: { page: PageArtifact; score: number } | null = null;
  for (const page of pages) {
    const $ = page.$;
    if (!$) continue;
    const urlScore = IMPRESSUM_LINK.test(page.url) ? 3 : 0;
    const linkScore =
      $("a")
        .toArray()
        .filter(
          (el) =>
            IMPRESSUM_LINK.test($(el).text()) ||
            IMPRESSUM_LINK.test($(el).attr("href") ?? ""),
        ).length > 0
        ? 2
        : 0;
    const headingScore = $("h1,h2,h3")
      .toArray()
      .some((el) => IMPRESSUM_LINK.test($(el).text()))
      ? 2
      : 0;
    const score = urlScore + linkScore + headingScore;
    if (score > 0 && (!candidate || score > candidate.score))
      candidate = { page, score };
  }

  const legalPage = candidate?.page ?? primary;
  const $ = legalPage?.$;
  const legalHtml = legalPage?.body ?? "";
  const legalText = $ ? $.root().text().replace(/\s+/g, " ") : "";
  const homeText = primary?.$
    ? primary.$("body").text().replace(/\s+/g, " ")
    : "";
  const combinedText = `${legalText} ${homeText}`;

  const detected =
    IMPRESSUM_LINK.test(legalPage?.url ?? "") ||
    (candidate !== null && legalText.length > 0) ||
    combinedText.search(IMPRESSUM_LINK) !== -1;

  // Address signals. A mailing footer is a weak signal; a legal page that
  // carries both a street and a postal code is the strong one.
  const addressOnLegal =
    ADDRESS_DE.test(legalText) || ADDRESS_GENERIC.test(legalText);
  const addressOnHome =
    ADDRESS_DE.test(homeText) || ADDRESS_GENERIC.test(homeText);

  const phoneOnLegal = PHONE.test(legalText) || PHONE_TEL_HREF.test(legalHtml);
  const phoneOnHome =
    PHONE.test(homeText) || PHONE_TEL_HREF.test(primary?.body ?? "");

  const emailOnLegal =
    EMAIL_HREF.test(legalHtml) || /[\w.+-]+@[\w-]+\.[\w.]{2,}/.test(legalText);
  const emailOnHome =
    EMAIL_HREF.test(primary?.body ?? "") ||
    /[\w.+-]+@[\w-]+\.[\w.]{2,}/.test(homeText);

  const nameOnLegal = ENTITY_FORMS.test(legalText);
  const registerOnLegal = REGISTER.test(legalText);
  const vatMatch = VAT.exec(legalText);
  const vatOnLegal = Boolean(vatMatch && (vatMatch[1] || vatMatch[2]));
  const representationOnLegal = REPRESENTATION.test(legalText);

  let score = 0;
  if (detected) score += 20;
  if (nameOnLegal) score += 20;
  if (addressOnLegal || addressOnHome) score += 22;
  if (phoneOnLegal || phoneOnHome) score += 12;
  if (emailOnLegal || emailOnHome) score += 12;
  if (registerOnLegal) score += 8;
  if (vatOnLegal) score += 6;
  if (representationOnLegal) score += 6;

  return {
    detected: detected || score > 0,
    url: candidate?.page.url ?? null,
    hasCompanyName: nameOnLegal,
    hasPostalAddress: addressOnLegal || addressOnHome,
    hasPhone: phoneOnLegal || phoneOnHome,
    hasEmail: emailOnLegal || emailOnHome,
    hasRegisterEntry: registerOnLegal,
    hasVatId: vatOnLegal,
    hasRepresentation: representationOnLegal,
    score: Math.min(100, score),
  };
}

export { IMPRESSUM_LINK };
