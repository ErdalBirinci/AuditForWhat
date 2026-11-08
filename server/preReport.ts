import { jsPDF } from "jspdf";
import { LATO_BOLD, LATO_REGULAR } from "../src/lib/pdfFont.js";
import type { PrecheckReport } from "./publicInsights.js";

/**
 * The one-page report the free check hands over.
 *
 * The check itself is a handful of facts read off one response, and on screen it
 * is exactly that: a list a visitor can scan in ten seconds. Nothing about it
 * justifies a dossier, and nothing about it should pretend to be one — so this
 * page is one page, states its four findings, and says in the same breath what
 * it did not do. The sentence that matters most is the one naming the limits: a
 * free document that reads like a paid one is a document that misleads the
 * person who has not paid yet, which is the worst possible reader to mislead.
 *
 * It is generated on the engine rather than in the browser because the engine is
 * where the measurement already happened and because a PDF drawn in the client
 * is a PDF an agency can rewrite.
 */
type RGB = [number, number, number];

const PAGE = { width: 595.28, height: 841.89 };
const M = 48;
const RIGHT = PAGE.width - M;

const BAND: RGB = [18, 20, 26];
const ACCENT: RGB = [80, 112, 255];
const INK: RGB = [24, 25, 28];
const MUTED: RGB = [92, 94, 100];
const FAINT: RGB = [138, 140, 146];
const HAIRLINE: RGB = [226, 228, 234];
const PASS: RGB = [0, 140, 92];
const FAIL: RGB = [186, 62, 54];

interface Copy {
  kicker: string;
  title: string;
  measured: string;
  results: string;
  limitsHeading: string;
  limits: string;
  cta: string;
  ctaBody: string;
  contact: string;
  labels: Record<string, string>;
  pass: string;
  fail: string;
  page: string;
}

const COPY: Record<string, Copy> = {
  en: {
    kicker: "FREE CHECK",
    title: "What your pages already say",
    measured: "Measured on {host}, one request, {at}",
    results: "What the response showed",
    limitsHeading: "What this is not",
    limits:
      "This is one response, not an audit. There was no crawl, no consent run, no ledger and no score — those need the pages behind the front door. A passing line below means the server sent that header on this page, not that the site complies.",
    cta: "The full dossier",
    ctaBody:
      "Crawls up to 15 pages, runs the consent gate both ways, checks the cookies actually set against the notice that declares them, and seals every observation with a hash chain. Delivered as a PDF.",
    contact: "Questions: reply to the address this report was sent from.",
    labels: {
      csp: "Content-Security-Policy",
      hsts: "Strict-Transport-Security",
      cookies: "Cookies set before consent",
      consent: "Consent gate",
      privacy: "Privacy notice link",
      framing: "Clickjacking protection",
    },
    pass: "present",
    fail: "missing",
    page: "Page 1 of 1",
  },
  tr: {
    kicker: "ÜCRETSİZ KONTROL",
    title: "Sayfalarınızın şu anda ne söylediği",
    measured: "{host} üzerinde, tek istek, {at}",
    results: "Yanıtın gösterdiği",
    limitsHeading: "Bu bir denetim değil",
    limits:
      "Bu tek bir yanıt, denetim değil. Tarama yok, onay akışı çalıştırılmadı, defter yok, skor yok — bunlar kapının arkasındaki sayfaları gerektirir. Aşağıdaki “var” satırı, sunucunun bu sayfada o başlığı gönderdiği anlamına gelir; sitenin uyumlu olduğu anlamına gelmez.",
    cta: "Tam dossie",
    ctaBody:
      "15 sayfaya kadar tarar, onay kapısını iki yönde çalıştırır, gerçekten kurulan çerezleri bildirilen çerezlerle karşılaştırır ve her gözlemi hash zinciriyle mühürler. PDF olarak teslim edilir.",
    contact: "Sorularınız için bu raporun gönderildiği adrese yanıt verin.",
    labels: {
      csp: "Content-Security-Policy",
      hsts: "Strict-Transport-Security",
      cookies: "Onaydan önce kurulan çerezler",
      consent: "Onay afişi",
      privacy: "Gizlilik bildirimi bağlantısı",
      framing: "Clickjacking koruması",
    },
    pass: "var",
    fail: "eksik",
    page: "Sayfa 1 / 1",
  },
  de: {
    kicker: "KOSTENLOSE PRÜFUNG",
    title: "Was Ihre Seiten bereits verraten",
    measured: "Gemessen auf {host}, eine Anfrage, {at}",
    results: "Was die Antwort gezeigt hat",
    limitsHeading: "Was das nicht ist",
    limits:
      "Das ist eine Antwort, kein Audit. Kein Crawl, kein Consent-Durchlauf, kein Journal, keine Bewertung — dafür braucht es die Seiten hinter der Startseite. Ein „vorhanden“ unten heißt: der Server hat diesen Header auf dieser Seite gesendet, nicht: die Website ist konform.",
    cta: "Das vollständige Dossier",
    ctaBody:
      "Crawlt bis zu 15 Seiten, fährt das Consent-Gate in beide Richtungen, vergleicht tatsächlich gesetzte Cookies mit den erklärten und versiegelt jede Beobachtung mit einer Hash-Kette. Lieferung als PDF.",
    contact:
      "Fragen: antworten Sie auf die Adresse, von der dieser Bericht kam.",
    labels: {
      csp: "Content-Security-Policy",
      hsts: "Strict-Transport-Security",
      cookies: "Cookies vor der Einwilligung",
      consent: "Consent-Banner",
      privacy: "Link zur Datenschutzerklärung",
      framing: "Clickjacking-Schutz",
    },
    pass: "vorhanden",
    fail: "fehlt",
    page: "Seite 1 von 1",
  },
  fr: {
    kicker: "CONTRÔLE GRATUIT",
    title: "Ce que vos pages disent déjà",
    measured: "Mesuré sur {host}, une requête, {at}",
    results: "Ce que la réponse a montré",
    limitsHeading: "Ce que ceci n'est pas",
    limits:
      "Il s'agit d'une réponse, pas d'un audit. Aucun crawl, aucune exécution du consentement, aucun registre, aucun score — il faudrait les pages derrière la porte d'entrée. Une ligne « présent » ci-dessous signifie que le serveur a envoyé cet en-tête sur cette page, pas que le site est conforme.",
    cta: "Le dossier complet",
    ctaBody:
      "Explore jusqu'à 15 pages, exécute le portail de consentement dans les deux sens, compare les cookies réellement déposés à ceux qui sont déclarés et scelle chaque observation par une chaîne de hachage. Livré en PDF.",
    contact:
      "Questions : répondez à l'adresse depuis laquelle ce rapport est envoyé.",
    labels: {
      csp: "Content-Security-Policy",
      hsts: "Strict-Transport-Security",
      cookies: "Cookies avant consentement",
      consent: "Portail de consentement",
      privacy: "Lien vers la politique de confidentialité",
      framing: "Protection contre le clickjacking",
    },
    pass: "présent",
    fail: "absent",
    page: "Page 1 sur 1",
  },
};

export function preReportCopy(localeLabel: string): Copy {
  return COPY[localeLabel] ?? COPY.en!;
}

/** One-page report, as bytes. */
export function buildPreReport(
  report: PrecheckReport,
  localeLabel: string,
): { bytes: Uint8Array; filename: string } {
  const copy = preReportCopy(localeLabel);
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });

  doc.addFileToVFS("Lato-Regular.ttf", LATO_REGULAR);
  doc.addFont("Lato-Regular.ttf", "Lato", "normal");
  doc.addFileToVFS("Lato-Bold.ttf", LATO_BOLD);
  doc.addFont("Lato-Bold.ttf", "Lato", "bold");
  doc.setFont("Lato", "normal");

  // Masthead: the band is the only dark surface in the document, which is what
  // makes the page read as a document rather than as a printed form.
  doc.setFillColor(...BAND);
  doc.rect(0, 0, PAGE.width, 112, "F");
  doc.setTextColor(168, 174, 190);
  doc.setFont("Lato", "bold");
  doc.setFontSize(8);
  doc.text(copy.kicker, M, 42);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(19);
  doc.text(copy.title, M, 70);

  const at = new Date().toISOString().replace("T", " ").slice(0, 16);
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...FAINT);
  doc.text(
    copy.measured.replace("{host}", report.host).replace("{at}", `${at} UTC`),
    M,
    92,
  );

  // The checks, one row each. The mark is a word rather than a glyph: the
  // subsetted face has no tick, and a box a reader has to look up is worse than
  // the word they already know.
  let y = 156;
  doc.setFont("Lato", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...FAINT);
  doc.text(copy.results.toUpperCase(), M, y);
  y += 16;
  doc.setDrawColor(...HAIRLINE);
  doc.setLineWidth(0.6);
  doc.line(M, y, RIGHT, y);
  y += 20;

  for (const check of report.checks) {
    doc.setFont("Lato", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(copy.labels[check.id] ?? check.id, M, y);

    doc.setFont("Lato", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const detail = doc.splitTextToSize(check.detail, 190) as string[];
    doc.text(detail[0] ?? "", RIGHT, y, { align: "right" });

    doc.setFont("Lato", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...(check.ok ? PASS : FAIL));
    doc.text(copy[check.ok ? "pass" : "fail"].toUpperCase(), RIGHT, y + 11, {
      align: "right",
    });

    y += 26;
    doc.setDrawColor(...HAIRLINE);
    doc.line(M, y - 12, RIGHT, y - 12);
  }

  // The limits, in the place a reader looks after the results and before the
  // offer — the only honest place for them.
  y += 18;
  doc.setFont("Lato", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...FAINT);
  doc.text(copy.limitsHeading.toUpperCase(), M, y);
  y += 14;
  doc.setFont("Lato", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  for (const line of doc.splitTextToSize(copy.limits, RIGHT - M) as string[]) {
    doc.text(line, M, y);
    y += 12.5;
  }

  // The offer: one accent rule, one sentence, nothing that looks like a score.
  y += 14;
  doc.setDrawColor(...ACCENT);
  doc.setLineWidth(2);
  doc.line(M, y, M + 34, y);
  y += 22;
  doc.setFont("Lato", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text(copy.cta, M, y);
  y += 16;
  doc.setFont("Lato", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  for (const line of doc.splitTextToSize(copy.ctaBody, RIGHT - M) as string[]) {
    doc.text(line, M, y);
    y += 12.5;
  }

  // Footer: where the document came from, and the page count of one.
  doc.setDrawColor(...HAIRLINE);
  doc.setLineWidth(0.6);
  doc.line(M, PAGE.height - 62, RIGHT, PAGE.height - 62);
  doc.setFont("Lato", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...FAINT);
  doc.text(copy.contact, M, PAGE.height - 44);
  doc.text(copy.page, RIGHT, PAGE.height - 44, { align: "right" });

  const buffer = doc.output("arraybuffer");
  const safeHost = report.host.replace(/[^a-z0-9.-]/gi, "-");
  return {
    bytes: new Uint8Array(buffer),
    filename: `${safeHost}-free-check.pdf`,
  };
}
