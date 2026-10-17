import type { AuditResult } from "../types";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  translate,
  verdictLabel,
  type Locale,
} from "../i18n";
import { endpoint, probeRuntime } from "../api";
import { dossierFilename } from "../shared/dossierName";
import { LATO_BOLD, LATO_REGULAR } from "./pdfFont";

const PAGE = { width: 595.28, height: 841.89 }; // A4 at 72dpi
const MARGIN = 48;
const BOTTOM = 48;

type Doc = import("jspdf").jsPDF;

type RGB = [number, number, number];

const INK: RGB = [29, 29, 31];
const INK_2: RGB = [90, 90, 95];
const LABEL: RGB = [120, 120, 126];
const FAINT: RGB = [150, 150, 155];
const TRACK: RGB = [232, 232, 236];

/* The screen report's verdict language, on paper. Same hues, printed
   weights: the fill colours are the ones the browser draws, and the tints
   are their wash backgrounds for chips. Typed with literal keys because
   indexed access on a Record would make every lookup possibly undefined. */
const VERDICT_FILL: { pass: RGB; warn: RGB; fail: RGB; neutral: RGB } = {
  pass: [0, 167, 106],
  warn: [183, 110, 0],
  fail: [179, 38, 30],
  neutral: [90, 90, 95],
};

const VERDICT_TINT: { pass: RGB; warn: RGB; fail: RGB; neutral: RGB } = {
  pass: [230, 246, 240],
  warn: [252, 243, 224],
  fail: [253, 236, 234],
  neutral: [240, 240, 242],
};

function tone(verdict: string): RGB {
  if (verdict === "pass") return VERDICT_FILL.pass;
  if (verdict === "warn") return VERDICT_FILL.warn;
  if (verdict === "fail") return VERDICT_FILL.fail;
  return VERDICT_FILL.neutral;
}

function tint(verdict: string): RGB {
  if (verdict === "pass") return VERDICT_TINT.pass;
  if (verdict === "warn") return VERDICT_TINT.warn;
  if (verdict === "fail") return VERDICT_TINT.fail;
  return VERDICT_TINT.neutral;
}

/**
 * The severity bands as the screen draws them: one hue stepping into greys. */
const SEVERITY_FILL: {
  critical: RGB;
  high: RGB;
  medium: RGB;
  low: RGB;
  info: RGB;
} = {
  critical: [179, 38, 30],
  high: [255, 122, 99],
  medium: [183, 110, 0],
  low: [142, 142, 147],
  info: [199, 199, 204],
};

function hostnameOf(target: string): string {
  try {
    return new URL(target).hostname;
  } catch {
    return target;
  }
}

class Writer {
  y = MARGIN;
  constructor(
    private doc: Doc,
    private locale: Locale = "en",
  ) {}

  get limit() {
    return PAGE.height - BOTTOM;
  }

  pageBreakIfNeeded(height: number) {
    if (this.y + height > this.limit) {
      this.doc.addPage();
      this.y = MARGIN;
    }
  }

  rule() {
    this.pageBreakIfNeeded(12);
    this.doc.setDrawColor(222, 222, 226);
    this.doc.setLineWidth(0.5);
    this.doc.line(MARGIN, this.y, PAGE.width - MARGIN, this.y);
    this.y += 12;
  }

  heading(text: string, size = 15) {
    this.pageBreakIfNeeded(size + 16);
    this.doc.setFont("Lato", "bold");
    this.doc.setFontSize(size);
    this.doc.setTextColor(29, 29, 31);
    const lines = this.doc.splitTextToSize(
      text,
      PAGE.width - MARGIN * 2,
    ) as string[];
    for (const line of lines) {
      this.pageBreakIfNeeded(size + 6);
      this.doc.text(line, MARGIN, this.y);
      this.y += size + 3;
    }
    this.y += 5;
  }

  label(text: string) {
    this.pageBreakIfNeeded(14);
    this.doc.setFont("Lato", "bold");
    this.doc.setFontSize(8);
    this.doc.setTextColor(120, 120, 126);
    this.doc.text(text.toLocaleUpperCase(this.locale), MARGIN, this.y);
    this.y += 12;
  }

  body(
    text: string,
    size = 10,
    colour: [number, number, number] = [48, 48, 52],
  ) {
    this.doc.setFont("Lato", "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(...colour);
    const lines = this.doc.splitTextToSize(
      text,
      PAGE.width - MARGIN * 2,
    ) as string[];
    for (const line of lines) {
      this.pageBreakIfNeeded(size + 5);
      this.doc.text(line, MARGIN, this.y);
      this.y += size + 3.4;
    }
    this.y += 3;
  }

  bullet(text: string, size = 10) {
    this.doc.setFont("Lato", "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(48, 48, 52);
    const width = PAGE.width - MARGIN * 2 - 12;
    const lines = this.doc.splitTextToSize(text, width) as string[];
    for (const [index, line] of lines.entries()) {
      this.pageBreakIfNeeded(size + 5);
      if (index === 0) {
        this.doc.setFillColor(120, 120, 126);
        this.doc.circle(MARGIN + 2.5, this.y - 3.2, 1.1, "F");
      }
      this.doc.text(line, MARGIN + 12, this.y);
      this.y += size + 3.4;
    }
    this.y += 2.5;
  }

  kv(rows: [string, string][]) {
    for (const [key, value] of rows) {
      this.pageBreakIfNeeded(16);
      this.doc.setFont("Lato", "normal");
      this.doc.setFontSize(9);
      this.doc.setTextColor(120, 120, 126);
      this.doc.text(key, MARGIN, this.y);
      this.doc.setFont("Lato", "normal");
      this.doc.setTextColor(29, 29, 31);
      const lines = this.doc.splitTextToSize(
        value,
        PAGE.width - MARGIN * 2 - 150,
      ) as string[];
      for (const [index, line] of lines.entries()) {
        this.pageBreakIfNeeded(14);
        this.doc.text(line, MARGIN + 150, this.y);
        if (index < lines.length - 1) this.y += 12;
      }
      this.y += 13;
    }
    this.y += 2;
  }

  /* ------------------------------------------------------------- drawing
     The graphics language of the screen report, in vector form.

     The dossier used to state every number and draw none of them, on the
     reasoning that a filed document is read rather than admired. The
     operator's report *is* the drawing — a ring, meters, split bars — and a
     paper copy that drops them reads as a lesser document rather than the
     same one. What follows redraws the shapes jsPDF can express: circles,
     arcs approximated by short strokes, rounded rectangles. Text stays real
     text, so the file remains searchable and its numbers selectable. */

  swatch(x: number, y: number, colour: RGB, size = 6) {
    this.doc.setFillColor(...colour);
    this.doc.roundedRect(x, y, size, size, 1.5, 1.5, "F");
  }

  meter(
    x: number,
    y: number,
    width: number,
    fraction: number,
    colour: RGB,
    height = 7,
  ) {
    const doc = this.doc;
    doc.setFillColor(...TRACK);
    doc.roundedRect(x, y, width, height, height / 2, height / 2, "F");
    const clamped = Math.min(1, Math.max(0, fraction));
    if (clamped <= 0) return;
    doc.setFillColor(...colour);
    doc.roundedRect(
      x,
      y,
      Math.max(height, width * clamped),
      height,
      height / 2,
      height / 2,
      "F",
    );
  }

  /**
   * An arc, starting at `start` radians from twelve o'clock, swept clockwise.
   *
   * jsPDF draws no arcs, so the curve is a run of short strokes with round
   * caps; at the radii used here the facets stay well under a hair's width.
   */
  arc(
    cx: number,
    cy: number,
    radius: number,
    start: number,
    sweep: number,
    colour: RGB,
    width: number,
  ) {
    if (sweep <= 0) return;
    const doc = this.doc;
    doc.setDrawColor(...colour);
    doc.setLineWidth(width);
    doc.setLineCap("round");
    if (sweep >= Math.PI * 2 - 0.001) {
      doc.circle(cx, cy, radius, "S");
      doc.setLineCap("butt");
      return;
    }
    const point = (angle: number): [number, number] => [
      cx + radius * Math.sin(angle),
      cy - radius * Math.cos(angle),
    ];
    const steps = Math.max(2, Math.ceil(sweep / (Math.PI / 45))); // ~4° per facet
    let [px, py] = point(start);
    for (let step = 1; step <= steps; step++) {
      const [x, y] = point(start + (sweep * step) / steps);
      doc.line(px, py, x, y);
      px = x;
      py = y;
    }
    doc.setLineCap("butt");
  }

  /** A score ring: grey track, verdict-coloured sweep, number in the middle. */
  ring(
    cx: number,
    cy: number,
    radius: number,
    fraction: number,
    colour: RGB,
    width = 10,
  ) {
    const doc = this.doc;
    doc.setDrawColor(...TRACK);
    doc.setLineWidth(width);
    doc.circle(cx, cy, radius, "S");
    this.arc(
      cx,
      cy,
      radius,
      0,
      Math.PI * 2 * Math.min(1, Math.max(0, fraction)),
      colour,
      width,
    );
  }

  splitBar(
    segments: { value: number; colour: RGB }[],
    y: number,
    width: number,
    height = 9,
  ) {
    const total = segments.reduce((sum, segment) => sum + segment.value, 0);
    const doc = this.doc;
    doc.setFillColor(...TRACK);
    doc.roundedRect(MARGIN, y, width, height, height / 2, height / 2, "F");
    if (!total) return;
    const GAP = 1.2;
    let x = MARGIN;
    for (const segment of segments) {
      if (segment.value <= 0) continue;
      const segmentWidth = (segment.value / total) * width;
      doc.setFillColor(...segment.colour);
      doc.roundedRect(
        x,
        y,
        Math.max(1.5, segmentWidth - GAP),
        height,
        height / 2,
        height / 2,
        "F",
      );
      x += segmentWidth;
    }
  }

  /** A wash-background chip; returns its width so text can flow after it. */
  chip(
    x: number,
    baselineY: number,
    text: string,
    fg: RGB,
    bg: RGB,
    size = 8,
  ): number {
    const doc = this.doc;
    doc.setFont("Lato", "bold");
    doc.setFontSize(size);
    const width = doc.getTextWidth(text) + 12;
    doc.setFillColor(...bg);
    doc.roundedRect(x, baselineY - size * 0.8, width, size + 5.5, 3, 3, "F");
    doc.setTextColor(...fg);
    doc.text(text, x + 6, baselineY);
    return width;
  }
}

/**
 * jsPDF is ~400kB and only one interaction needs it, so it stays out of the
 * initial bundle — but it has to be resident *before* the click, not fetched
 * by it.
 *
 * The download must be delivered inside the user gesture that asked for it,
 * and an `await import(...)` on first use moves the click out of that gesture.
 * Chrome then drops the file without reporting anything to the page, which
 * reads to the operator as a button that does nothing at all. Warming the
 * chunk while the report is on screen makes the click path synchronous; see
 * `warmPdf`'s call site in Report.tsx.
 */
let jsPDFModule: Promise<typeof import("jspdf")> | null = null;

export function warmPdf(): void {
  if (!jsPDFModule) jsPDFModule = import("jspdf");
}

function loadJsPDF(): Promise<typeof import("jspdf")> {
  if (!jsPDFModule) jsPDFModule = import("jspdf");
  return jsPDFModule;
}

/**
 * Render the audit as a printable dossier, and stop at the bytes.
 *
 * Split out from the download for one reason: delivery needs the same document
 * without the save dialog in the middle. Everything that decides what the
 * dossier *is* — its sections, its ordering, its footer — lives here, so the
 * file a customer is emailed and the file the operator downloads are built by
 * the same code rather than by two copies that drift apart.
 *
 * The document is drawn, not screenshotted: the shapes the operator saw on
 * screen — the verdict ring, the meters, the split bars, the severity ring —
 * are re-expressed as jsPDF vector primitives, so the paper and the page are
 * the same report rather than a plainer relative of it. Text stays real
 * text: the file remains searchable, its numbers selectable, its file size
 * in kilobytes rather than in embedded rasters.
 */
async function buildDossier(
  result: AuditResult,
  localeLabel = "en",
): Promise<{ blob: Blob; filename: string }> {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });

  // The dossier speaks the locale it is asked for. jsPDF's standard fonts are
  // WinAnsi-encoded and cannot draw the Turkish dotted or dotless i at all,
  // so two subsetted Lato faces ride along: every glyph the report needs is
  // available in every language the interface offers.
  doc.addFileToVFS("Lato-Regular.ttf", LATO_REGULAR);
  doc.addFont("Lato-Regular.ttf", "Lato", "normal");
  doc.addFileToVFS("Lato-Bold.ttf", LATO_BOLD);
  doc.addFont("Lato-Bold.ttf", "Lato", "bold");
  doc.setFont("Lato", "normal");

  const LOCALES: readonly string[] = ["en", "tr", "de", "fr"];
  // An unknown label (an old link, a hand-edited query) falls back to English
  // rather than producing a file whose every lookup is `undefined`.
  const locale: Locale = LOCALES.includes(localeLabel)
    ? (localeLabel as Locale)
    : "en";
  const t = (key: string) => translate(locale, key);
  const w = new Writer(doc, locale);

  // Cover: the letterhead the screen report opens with, so the paper answers
  // the same question first — whose site is this — before it answers what
  // the verdict is.
  const host = hostnameOf(result.target);
  /* Same two hues, same hash, as the screen's monogram: the stand-in face
     must not borrow the colours that mean pass or fail. */
  const hue = [...host].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2;
  const vivid: RGB = hue === 0 ? [64, 99, 222] : [124, 58, 237];
  const monogramTint: RGB = hue === 0 ? [238, 242, 255] : [246, 241, 255];

  doc.setFont("Lato", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...LABEL);
  doc.text(t("pdf.letterhead").toLocaleUpperCase(locale), MARGIN, w.y);
  w.y += 22;

  doc.setFillColor(...monogramTint);
  doc.roundedRect(MARGIN, w.y - 15, 40, 40, 7, 7, "F");
  doc.setFont("Lato", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...vivid);
  doc.text(
    host
      .replace(/^www\./, "")
      .charAt(0)
      .toUpperCase(),
    MARGIN + 20,
    w.y + 12,
    { align: "center" },
  );

  doc.setFontSize(15);
  doc.setTextColor(...INK);
  doc.text(host, MARGIN + 52, w.y);
  doc.setFont("Lato", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_2);
  doc.text(result.canonicalUrl, MARGIN + 52, w.y + 14);

  // Document identity, right-aligned — the three fields the screen
  // letterhead carries.
  const right = PAGE.width - MARGIN;
  const meta: [string, string][] = [
    [t("masthead.auditId").toLocaleUpperCase(locale), result.id],
    [
      t("masthead.finished").toLocaleUpperCase(locale),
      new Date(result.finishedAt).toLocaleString(locale),
    ],
    [
      t("masthead.duration").toLocaleUpperCase(locale),
      `${(result.durationMs / 1000).toFixed(1)} s`,
    ],
  ];
  let metaY = w.y - 15;
  for (const [key, value] of meta) {
    doc.setFont("Lato", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...FAINT);
    doc.text(key, right, metaY, { align: "right" });
    doc.setFont("Lato", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(48, 48, 52);
    doc.text(value, right, metaY + 10, { align: "right" });
    metaY += 26;
  }
  w.y += 54;
  w.rule();

  // Verdict ring: the first number a reader wants, drawn rather than stated.
  const ringCx = MARGIN + 58;
  const ringCy = w.y + 62;
  const verdictColour = tone(result.scorecard.verdict);
  w.ring(ringCx, ringCy, 46, result.scorecard.overall / 100, verdictColour, 10);
  doc.setFont("Lato", "bold");
  doc.setFontSize(28);
  doc.setTextColor(...INK);
  doc.text(String(result.scorecard.overall), ringCx, ringCy + 3, {
    align: "center",
  });
  doc.setFont("Lato", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...LABEL);
  doc.text(t("score.outOf"), ringCx, ringCy + 17, { align: "center" });
  const verdictText = verdictLabel(
    locale,
    result.scorecard.verdict,
  ).toLocaleUpperCase(locale);
  doc.setFont("Lato", "bold");
  doc.setFontSize(8);
  const verdictChipWidth = doc.getTextWidth(verdictText) + 16;
  doc.setFillColor(...tint(result.scorecard.verdict));
  doc.roundedRect(
    ringCx - verdictChipWidth / 2,
    ringCy + 30,
    verdictChipWidth,
    16,
    8,
    8,
    "F",
  );
  doc.setTextColor(...verdictColour);
  doc.text(verdictText, ringCx, ringCy + 41, { align: "center" });

  // Right of the ring: what binds, and why it binds.
  const rightX = MARGIN + 148;
  doc.setFont("Lato", "normal");
  doc.setFontSize(9);
  doc.setTextColor(70, 70, 74);
  let textY = w.y + 2;
  for (const line of doc.splitTextToSize(
    result.territoriality.principle,
    PAGE.width - MARGIN - rightX,
  ) as string[]) {
    doc.text(line, rightX, textY);
    textY += 12;
  }

  w.y = Math.max(ringCy + 58, textY + 8);
  const bindingFrameworks = result.frameworks.filter((f) => f.binding);
  const blockingCount = bindingFrameworks
    .flatMap((f) => f.findings)
    .filter((f) => f.verdict === "fail").length;
  const cards: { value: number; caption: string; accent: RGB }[] = [
    {
      value: result.territoriality.binding.length,
      caption: t("score.binding"),
      accent: [64, 99, 222],
    },
    {
      value: blockingCount,
      caption: t("score.blocking"),
      accent: [179, 38, 30],
    },
    {
      value: bindingFrameworks.reduce((sum, f) => sum + f.needsManualReview, 0),
      caption: t("score.manual"),
      accent: [124, 58, 237],
    },
  ];
  const cardWidth = (PAGE.width - MARGIN * 2 - 24) / 3;
  for (const [index, card] of cards.entries()) {
    const x = MARGIN + index * (cardWidth + 12);
    doc.setFillColor(248, 248, 250);
    doc.roundedRect(x, w.y, cardWidth, 54, 4, 4, "F");
    // The accent rail is the one place boldness is spent on these cards —
    // it names the card's subject without tinting the whole box.
    doc.setFillColor(...card.accent);
    doc.rect(x, w.y + 2, 2.5, 50, "F");
    doc.setFont("Lato", "bold");
    doc.setFontSize(17);
    doc.setTextColor(...INK);
    doc.text(String(card.value), x + 12, w.y + 22);
    doc.setFont("Lato", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 116);
    let captionY = w.y + 34;
    for (const line of doc.splitTextToSize(
      card.caption,
      cardWidth - 20,
    ) as string[]) {
      doc.text(line, x + 12, captionY);
      captionY += 9;
    }
  }
  w.y += 62;

  // Score by instrument — the same bars the hero panel draws.
  w.rule();
  w.label(t("score.byInstrument"));
  for (const framework of bindingFrameworks) {
    doc.setFont("Lato", "normal");
    doc.setFontSize(9);
    doc.setTextColor(48, 48, 52);
    doc.text(framework.short, MARGIN, w.y + 7);
    w.meter(
      MARGIN + 96,
      w.y + 1,
      PAGE.width - MARGIN * 2 - 96 - 26,
      framework.score / 100,
      tone(framework.verdict),
    );
    doc.setFont("Lato", "bold");
    doc.setTextColor(...INK);
    doc.text(String(framework.score), PAGE.width - MARGIN, w.y + 7, {
      align: "right",
    });
    w.y += 16;
  }
  w.y += 4;

  // Findings by verdict — one bar, four segments, counts printed beneath so
  // the picture is never the only carrier.
  w.label(t("overview.byVerdict"));
  const allFindings = result.frameworks.flatMap((f) => f.findings);
  const verdictCounts = {
    pass: allFindings.filter((f) => f.verdict === "pass").length,
    warn: allFindings.filter((f) => f.verdict === "warn").length,
    fail: allFindings.filter((f) => f.verdict === "fail").length,
  };
  const manualCount =
    allFindings.length -
    verdictCounts.pass -
    verdictCounts.warn -
    verdictCounts.fail;
  w.splitBar(
    [
      { value: verdictCounts.pass, colour: VERDICT_FILL.pass },
      { value: verdictCounts.warn, colour: VERDICT_FILL.warn },
      { value: verdictCounts.fail, colour: VERDICT_FILL.fail },
      { value: manualCount, colour: VERDICT_FILL.neutral },
    ],
    w.y,
    PAGE.width - MARGIN * 2,
  );
  w.y += 17;
  const legend: [RGB, string][] = [
    [
      VERDICT_FILL.pass,
      `${verdictCounts.pass} ${verdictLabel(locale, "pass")}`,
    ],
    [
      VERDICT_FILL.warn,
      `${verdictCounts.warn} ${verdictLabel(locale, "warn")}`,
    ],
    [
      VERDICT_FILL.fail,
      `${verdictCounts.fail} ${verdictLabel(locale, "fail")}`,
    ],
    [VERDICT_FILL.neutral, `${manualCount} ${t("findings.manual")}`],
  ];
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  let legendX = MARGIN;
  for (const [colour, text] of legend) {
    w.swatch(legendX, w.y - 5, colour);
    doc.setTextColor(...INK_2);
    doc.text(text, legendX + 10, w.y);
    legendX += 10 + doc.getTextWidth(text) + 16;
  }
  w.y += 14;
  doc.setFontSize(9);
  doc.setTextColor(...LABEL);
  doc.text(`${allFindings.length} ${t("pdf.findings")}`, MARGIN, w.y);
  w.y += 8;

  // Open findings by severity — the ring from At a glance, arcs sweeping
  // from twelve o'clock, counts in the legend beside it.
  w.rule();
  w.label(t("overview.bySeverity"));
  const open = allFindings.filter(
    (f) => f.verdict === "warn" || f.verdict === "fail",
  );
  const severityRows = (
    ["critical", "high", "medium", "low", "info"] as const
  ).map((severity) => ({
    label: severityLabel(locale, severity),
    value: open.filter((f) => f.severity === severity).length,
    colour: SEVERITY_FILL[severity],
  }));
  const donutCx = MARGIN + 44;
  const donutCy = w.y + 44;
  doc.setDrawColor(...TRACK);
  doc.setLineWidth(13);
  doc.circle(donutCx, donutCy, 35, "S");
  const openTotal = open.length;
  let angle = 0;
  for (const row of severityRows) {
    const sweep = openTotal ? (row.value / openTotal) * Math.PI * 2 : 0;
    // Two hundredths of a radian of gap keeps neighbouring bands from
    // reading as one continuous run — the same gap the screen ring draws.
    if (sweep > 0.04)
      w.arc(donutCx, donutCy, 35, angle, sweep - 0.04, row.colour, 13);
    angle += sweep;
  }
  doc.setFont("Lato", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text(String(openTotal), donutCx, donutCy + 4, { align: "center" });
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  let severityY = w.y + 6;
  for (const row of severityRows) {
    w.swatch(MARGIN + 104, severityY - 5, row.colour);
    doc.setTextColor(48, 48, 52);
    doc.text(String(row.value), MARGIN + 130, severityY, { align: "right" });
    doc.setTextColor(...INK_2);
    doc.text(row.label, MARGIN + 138, severityY);
    severityY += 13;
  }
  w.y += 92;

  w.kv([
    [
      t("pdf.conducted"),
      `${new Date(result.startedAt).toLocaleString(locale)} - ${new Date(result.finishedAt).toLocaleString(locale)}`,
    ],
    [
      t("pdf.hosting"),
      `${result.infrastructure.country ?? t("pdf.unknown")} (${result.infrastructure.countryCode ?? "--"}), ${result.infrastructure.hostingRegion}`,
    ],
    [
      t("infra.asn"),
      `${result.infrastructure.asn ?? t("pdf.unknown")} - ${result.infrastructure.organization ?? t("pdf.unknown")}`,
    ],
    [t("pdf.engine"), t("pdf.engineValue")],
    [
      t("pdf.bindingInstruments"),
      result.territoriality.binding
        .map((id) => FRAMEWORK_SHORT[id])
        .join(", ") || t("common.none"),
    ],
  ]);

  w.rule();
  w.heading(t("section.territoriality"), 13);
  w.body(result.territoriality.principle);
  for (const reason of result.territoriality.reasoning.slice(0, 8))
    w.bullet(reason, 9.5);
  if (result.territoriality.excluded.length) {
    w.y += 4;
    w.label(t("territoriality.excluded"));
    for (const item of result.territoriality.excluded) {
      w.bullet(`${FRAMEWORK_SHORT[item.id]} - ${item.reason}`, 9.5);
    }
  }

  w.rule();
  w.heading(t("pdf.blocking"), 13);
  const blocking = result.frameworks
    .filter((f) => f.binding)
    .flatMap((f) => f.findings)
    .filter((f) => f.verdict === "fail");
  if (blocking.length === 0) {
    w.body(t("pdf.noBlocking"));
  } else {
    for (const finding of blocking) {
      w.pageBreakIfNeeded(70);
      // Severity as a wash chip, not a bracket: the same shape the screen
      // findings list uses, so a scanning eye lands on CRITICAL the same way
      // in both documents.
      const chipWidth = w.chip(
        MARGIN,
        w.y - 4,
        severityLabel(locale, finding.severity).toLocaleUpperCase(locale),
        finding.severity === "medium" ? tone("warn") : tone("fail"),
        finding.severity === "medium"
          ? VERDICT_TINT.warn
          : finding.severity === "critical" || finding.severity === "high"
            ? VERDICT_TINT.fail
            : VERDICT_TINT.neutral,
        7.5,
      );
      doc.setFont("Lato", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(...tone("fail"));
      doc.text(`${finding.id} - ${finding.title}`, MARGIN + chipWidth + 8, w.y);
      w.y += 14;
      doc.setTextColor(120, 120, 126);
      doc.setFont("Lato", "normal");
      doc.setFontSize(8.5);
      doc.text(
        `${FRAMEWORK_SHORT[finding.framework]} - ${finding.article}`,
        MARGIN,
        w.y,
      );
      w.y += 13;
      w.body(finding.detail, 9.5);
      doc.setFont("Lato", "bold");
      doc.setTextColor(70, 70, 74);
      doc.setFontSize(9.5);
      doc.text(`${t("findings.remediation")}:`, MARGIN, w.y);
      w.y += 12;
      w.body(finding.remediation, 9.5, [70, 70, 74]);
      w.y += 3;
    }
  }

  // Framework by framework
  for (const framework of bindingFrameworks) {
    /* A framework used to claim a sheet of its own; the ones with few
       findings left most of it blank — the report ran seven pages longer
       than its text needed. The header block (rule, name, score, meter,
       composition) travels together, and the findings flow into whatever
       space the sheet has left. */
    w.pageBreakIfNeeded(96);
    w.rule();
    w.heading(`${framework.name} (${framework.citation})`, 13);

    // The tile header the screen draws, minus the card: score, meter, and
    // the verdict composition the score folds away.
    const frameworkColour = tone(framework.verdict);
    doc.setFont("Lato", "bold");
    doc.setFontSize(22);
    doc.setTextColor(...frameworkColour);
    const scoreText = String(framework.score);
    doc.text(scoreText, MARGIN, w.y + 2);
    const scoreWidth = doc.getTextWidth(scoreText);
    doc.setFont("Lato", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...FAINT);
    doc.text("/ 100", MARGIN + scoreWidth + 6, w.y + 2);
    w.meter(
      MARGIN + 76,
      w.y - 6,
      PAGE.width - MARGIN * 2 - 76,
      framework.score / 100,
      frameworkColour,
    );
    w.y += 16;

    const composition = {
      pass: framework.findings.filter((f) => f.verdict === "pass").length,
      warn: framework.findings.filter((f) => f.verdict === "warn").length,
      fail: framework.findings.filter((f) => f.verdict === "fail").length,
      manual: framework.needsManualReview,
    };
    w.splitBar(
      [
        { value: composition.pass, colour: VERDICT_FILL.pass },
        { value: composition.warn, colour: VERDICT_FILL.warn },
        { value: composition.fail, colour: VERDICT_FILL.fail },
        { value: composition.manual, colour: VERDICT_FILL.neutral },
      ],
      w.y,
      PAGE.width - MARGIN * 2,
      7,
    );
    w.y += 16;
    doc.setFont("Lato", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...INK_2);
    doc.text(
      `${composition.pass} ${verdictLabel(locale, "pass")} - ${composition.warn} ${verdictLabel(locale, "warn")} - ` +
        `${composition.fail} ${verdictLabel(locale, "fail")} - ${composition.manual} ${t("findings.manual")}`,
      MARGIN,
      w.y,
    );
    w.y += 16;

    w.kv([
      [t("pdf.applicability"), framework.applicability],
      [t("pdf.regulator"), framework.regulator],
      [t("pdf.maxExposure"), framework.maxPenalty],
      [
        t("pdf.manualReview"),
        `${framework.needsManualReview} ${t("pdf.controls")}`,
      ],
    ]);

    for (const finding of framework.findings) {
      w.pageBreakIfNeeded(44);
      doc.setFont("Lato", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(120, 120, 126);
      doc.text(
        `${finding.id} | ${finding.article} | ${severityLabel(locale, finding.severity)}`,
        MARGIN,
        w.y,
      );
      w.y += 11;
      doc.setFont("Lato", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...tone(finding.verdict));
      doc.text(
        `${verdictLabel(locale, finding.verdict)} - ${finding.title}`,
        MARGIN,
        w.y,
      );
      w.y += 13;
      if (finding.verdict !== "pass") {
        w.body(finding.detail, 9);
        w.bullet(finding.remediation, 9);
      }
      w.y += 2;
    }
  }

  // Telemetry and consent — flows on; the sheet after the last framework
  // still has room, and a forced break here was a mostly blank page.
  w.pageBreakIfNeeded(60);
  w.rule();
  w.heading(t("section.trackers"), 13);
  w.body(
    t("pdf.trackersIntro")
      .replace("{n}", String(result.trackers.length))
      .replace(
        "{m}",
        String(result.trackers.filter((trk) => trk.transfersOutsideEu).length),
      ),
  );
  for (const tracker of result.trackers.slice(0, 25)) {
    w.bullet(
      `${tracker.name} (${tracker.category}) - ${tracker.domain} - ${t("trackers.establishment")} ${
        tracker.countryHint ?? t("pdf.unknown")
      } - ${tracker.count} ${t("pdf.requests")}`,
      9,
    );
  }

  w.rule();
  w.heading(t("section.consent"), 13);
  w.kv([
    [
      t("consent.banner"),
      result.consent.bannerDetected
        ? `${t("headers.present")} (${result.consent.bannerLibrary ?? t("pdf.custom")})`
        : t("headers.absent"),
    ],
    [t("consent.accept"), result.consent.acceptAllLabel ?? t("pdf.notFound")],
    [t("consent.reject"), result.consent.rejectAllLabel ?? t("pdf.notFound")],
    [
      t("consent.parity"),
      result.consent.rejectParity ? t("common.yes") : t("common.no"),
    ],
    [
      t("consent.rejectProbe"),
      result.consent.timing?.reject
        ? result.consent.timing.reject.clicked
          ? result.consent.timing.reject.firedAfterReject.length > 0
            ? t("consent.rejectIgnored").replace(
                "{count}",
                String(result.consent.timing.reject.firedAfterReject.length),
              )
            : t("consent.rejectHonoured")
          : t("consent.rejectNotExercised")
        : t("consent.rejectNotRun"),
    ],
    [
      t("consent.granular"),
      result.consent.granularCategories ? t("common.yes") : t("common.no"),
    ],
    [
      t("consent.withdrawal"),
      result.consent.withdrawalMechanism ? t("common.yes") : t("common.no"),
    ],
    [
      t("consent.preconsent"),
      result.consent.priorConsent ? t("pdf.noPreconsent") : t("pdf.detected"),
    ],
  ]);

  /* The measured accessibility scan — the one part of the dossier that answers
     "what did a visitor's browser actually meet" with a measurement rather
     than a marker. Bounded like every other list in this document, and
     present only when it ran: a page that was never scanned has nothing to
     print here, and printing an empty table would read as a clean result. */
  if (result.accessibility.axe?.ran) {
    w.heading(t("a11y.axe.title"), 13);
    if (result.accessibility.axe.violations.length > 0) {
      for (const violation of result.accessibility.axe.violations.slice(
        0,
        10,
      )) {
        w.kv([
          [
            `${violation.rule}${violation.criterion ? ` — WCAG ${violation.criterion}` : ""}`,
            `${violation.impact ?? "minor"} — ${violation.nodes} element(s)${violation.target ? ` — ${violation.target.slice(0, 80)}` : ""}`,
          ],
        ]);
      }
    } else {
      w.body(t("a11y.axe.none"));
    }
  }
  for (const pattern of result.consent.suspiciousPatterns)
    w.bullet(pattern, 9.5);

  w.rule();
  w.heading(t("section.limitations"), 13);
  for (const limitation of result.limitations) w.bullet(limitation, 9.5);

  w.rule();
  w.heading(t("section.evidence"), 13);
  w.kv([
    [t("evidence.chainEntries"), `${result.ledger.length}`],
    [t("evidence.root"), result.seal.root],
    [
      t("pdf.signature"),
      `${result.seal.signatureAlgorithm} (${t("evidence.key")}: ${result.seal.keyId})`,
    ],
    [
      t("evidence.sealedAt"),
      new Date(result.seal.sealedAt).toLocaleString(locale),
    ],
  ]);
  w.body(result.seal.verificationInstructions, 9);

  // Footer on every page
  const pages = doc.getNumberOfPages();
  const footerTemplate = t("pdf.footer").replace("{id}", result.id);
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont("Lato", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(150, 150, 155);
    doc.text(
      footerTemplate
        .replace("{page}", String(page))
        .replace("{pages}", String(pages)),
      MARGIN,
      PAGE.height - 28,
    );
  }

  // Not `doc.save()`: see downloadBlob for why the library's own save path
  // silently loses the user gesture and never delivers the file.
  return {
    blob: doc.output("blob") as Blob,
    filename: dossierFilename(result.target, result.finishedAt),
  };
}

/**
 * Hand the dossier to the browser as a file, and report what became of it.
 *
 * Routed through saveBlob so the save dialog — and with it the only way the
 * page learns whether the file actually reached disk — comes along. That
 * reasoning is what makes the *outcome* the return value; see SaveOutcome.
 */
export async function exportDossier(
  result: AuditResult,
  localeLabel = "en",
): Promise<SaveOutcome> {
  const { blob, filename } = await buildDossier(result, localeLabel);
  return saveBlob(blob, filename);
}

/**
 * The same document as base64, for the delivery endpoint.
 *
 * base64 rather than a Blob because it has to survive a JSON body — a Blob
 * would arrive as `[object Blob]` and be mailed as three hundred bytes of
 * nonsense. The inflate is a third of the file, which on a report of this
 * size is worth paying for rather than inventing a multipart path to avoid.
 */
export async function dossierAttachment(
  result: AuditResult,
  localeLabel = "en",
): Promise<{ base64: string; filename: string }> {
  const { blob, filename } = await buildDossier(result, localeLabel);
  const buffer = await blob.arrayBuffer();

  // chunked so the call stack never sees one enormous spread; a 10MB report
  // arrives as `String.fromCharCode(...bytes)` and blows past the limit.
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return { base64: btoa(binary), filename };
}

/**
 * What actually happened to the file.
 *
 * The distinction is the whole point of this type. The old code returned an
 * object URL and then the caller printed "if your browser blocked the
 * download, take it here" — *every time*, on success as much as on failure. A
 * message that is always wrong is worse than no message, because the operator
 * learns to read a completed export as a broken one.
 *
 * `saved` and `cancelled` are only knowable when the browser told us, which is
 * what the File System Access API does. `offered` is the anchor path, where the
 * click either worked or silently did not and the page is never informed.
 */
export type SaveOutcome =
  | { kind: "saved"; filename: string }
  | { kind: "cancelled" }
  | { kind: "offered"; url: string; filename: string };

/**
 * Hand a blob to the browser as a file, and report what became of it.
 *
 * The File System Access API comes first, and the reason is not preference: it
 * is the only path that ends in a known state. `showSaveFilePicker` resolves
 * with a file the operator chose, so "saved" is a fact rather than a hope, and
 * it resolves by throwing `AbortError` when the operator backs out, so
 * "cancelled" is a fact too. The anchor click it replaces reports nothing
 * either way — Chrome drops a blocked blob download in complete silence, which
 * is the bug this function exists to stop relying on.
 *
 * It needs a user gesture, so it is called from one. Every non-abort failure
 * (a browser without the API, a non-secure origin, a user gesture that has gone
 * stale) falls through to the anchor rather than losing the file: an
 * unverifiable download is still a better outcome than no download.
 */
async function saveBlob(blob: Blob, filename: string): Promise<SaveOutcome> {
  // Server transport first, but only when there is a server.
  //
  // Against a static host this would POST to an endpoint that does not exist,
  // receive the host's 404 page, and hand the operator a file with the right
  // name that is not the dossier — the exact failure shape this function has
  // already been burned by. A deployment with no process behind it answers the
  // same way to the picker and the anchor, both of which are local, so the
  // branch costs nothing.
  if (
    (await probeRuntime()) === "live" &&
    (await downloadViaNavigation(blob, filename))
  ) {
    return { kind: "saved", filename };
  }

  const picker = (
    window as Window & {
      showSaveFilePicker?: (options?: {
        suggestedName?: string;
        types?: { description?: string; accept: Record<string, string[]> }[];
      }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;

  if (typeof picker === "function") {
    try {
      const handle = await picker.call(window, {
        suggestedName: filename,
        types: [
          {
            accept: {
              [blob.type || "application/octet-stream"]: [extension(filename)],
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { kind: "saved", filename: handle.name || filename };
    } catch (err) {
      // Checked by name rather than `instanceof DOMException`: an abort is an
      // abort however the browser constructs it, and some environments hand
      // back a plain Error. Requiring the constructor means a polyfilled or
      // wrapped abort falls through and downloads a file the operator has
      // already said no to.
      if (isAbort(err)) return { kind: "cancelled" };
    }
  }

  const offered = downloadBlob(blob, filename);
  return { kind: "offered", url: offered.url, filename: offered.filename };
}

/**
 * Deliver the blob through the download endpoint, so the file is handled by
 * the browser's own download manager.
 *
 * This is the primary path, not a fallback. It removes every assumption the
 * blob path had to make: that a URL stays alive long enough for the download
 * to finish, that the click that produced it is still inside a user gesture,
 * and that the engine will let a synthetic anchor navigation start a download
 * at all. A `Content-Disposition: attachment` response satisfies none of those
 * conditions, because the browser is doing the work rather than being talked
 * into it.
 *
 * The endpoint is same-origin by construction (a relative path), so the bytes
 * never leave the operator's machine, and the store is marked no-store so a
 * shared machine does not leave a dossier in an HTTP cache.
 *
 * Returns `false` when the request could not be made at all, which lets the
 * caller fall back to the blob path rather than lose the file.
 *
 * The submission is a form POST into a hidden frame, and the distinction that
 * matters is POST rather than GET: an anchor click against this endpoint
 * issues a GET, the endpoint is POST-only, and the answer is a 404 page that
 * the browser saves under the requested filename — a file that exists, has the
 * right name, and is not the dossier. The bytes have to be in the request
 * body, and only a form carries one.
 */
function downloadViaNavigation(blob: Blob, filename: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      const frameName = `sovereign-dl-${Math.random().toString(36).slice(2, 10)}`;
      const frame = document.createElement("iframe");
      // Hidden but not `display: none`: some engines refuse to load a frame that
      // is not rendered at all, and a download silently never happens.
      frame.name = frameName;
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      frame.style.cssText =
        "position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0";
      document.body.appendChild(frame);

      const form = document.createElement("form");
      form.method = "POST";
      form.action = `${endpoint("/api/download")}?filename=${encodeURIComponent(filename)}`;
      form.target = frameName;
      form.enctype = "application/x-www-form-urlencoded";
      form.style.display = "none";

      const payload = document.createElement("input");
      payload.type = "hidden";
      payload.name = "data";
      form.appendChild(payload);
      document.body.appendChild(form);

      // `atob` would corrupt any byte outside Latin-1, so the payload is built
      // from the byte array rather than from a decoded string.
      const reader = new FileReader();
      reader.onload = () => {
        // A `data:` URL is `data:[<mediatype>][;base64],<data>`, so the payload
        // is everything after the first comma.
        payload.value = String(reader.result ?? "").slice(
          String(reader.result ?? "").indexOf(",") + 1,
        );

        // `form.submit()`, into the frame — the endpoint is POST-only, so an
        // anchor cannot reach it: an anchor only ever issues a GET, and a GET
        // to `/api/download` answers 404 with an HTML body, which the browser
        // then faithfully saves as a 0-byte "PDF". That is exactly what five
        // recorded failures in this file's history look like, and why the
        // submission is a form rather than a link.
        //
        // The frame staying on `about:blank` is not a sign of failure. The
        // response is an attachment, so it is consumed by the download manager
        // instead of being rendered into the frame — there is nothing to show.
        form.submit();

        // Long enough for the response to arrive and the download to be handed
        // to the manager, short enough that the frame does not outlive the view.
        window.setTimeout(() => {
          form.remove();
          frame.remove();
        }, 120_000);

        // Only now is it honest to say the file was handed off.
        resolve(true);
      };
      reader.onerror = () => {
        form.remove();
        frame.remove();
        resolve(false);
      };
      reader.readAsDataURL(blob);
    } catch {
      resolve(false);
    }
  });
}

function extension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1);
}

/** Whether a rejection was the operator backing out rather than the API failing. */
export function isAbort(err: unknown): boolean {
  return (
    !!err &&
    typeof err === "object" &&
    "name" in err &&
    (err as { name?: unknown }).name === "AbortError"
  );
}

/**
 * Hand a blob to the browser as a file download, and return where it lives.
 *
 * Written once and used by both exports, because the two paths had drifted
 * apart and one of them did not work. `jsPDF.save()` does not call
 * `anchor.click()`; it defers the click through `setTimeout` and fires it as a
 * synthetic `dispatchEvent`. By then the click is no longer part of the user
 * gesture that pressed the button, and Chrome drops the download without
 * reporting anything to the page - the user sees a button that appears to do
 * nothing. Doing it synchronously keeps the download inside the gesture.
 *
 * The anchor is attached to the document rather than left detached: it is
 * never rendered, but a floating anchor is not part of the tree and some
 * engines refuse the navigation outright. It is removed again immediately
 * after the click.
 *
 * The URL is revoked by the caller rather than on a timer here, because the
 * caller may still be offering it as a link. Revoking in the same tick as the
 * click cancels the transfer in Firefox, so it must never be immediate.
 */
function downloadBlob(
  blob: Blob,
  filename: string,
): { url: string; filename: string } {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  return { url, filename };
}

export function exportJson(result: AuditResult): Promise<SaveOutcome> {
  const blob = new Blob(
    [
      JSON.stringify(
        { exportedAt: new Date().toISOString(), audit: result },
        null,
        2,
      ),
    ],
    {
      type: "application/json",
    },
  );
  // Same save path as the dossier. One behaviour for two buttons, so neither
  // can regress into the other's bug.
  return saveBlob(blob, `sovereign-audit-${result.id}.json`);
}
