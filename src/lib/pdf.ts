import qrcodeFactory from "qrcode-generator";
import type {
  Attestation,
  AttestedScore,
  AuditResult,
  PageCapture,
  RestoreRefusal,
  Severity,
} from "../types";
import {
  capturesOf,
  captureProvenanceLine,
  captureRedactionLine,
  captureUnseenLine,
} from "../shared/captures";
import { FRAMEWORK_SHORT, type Locale } from "../i18n";
import {
  dossierText,
  normalizeDossierLanguage,
  type DossierLanguage,
} from "./dossierLanguage";
import { changeBullets, changeRows } from "./compare";
import { gistOf } from "./jurisdiction";
import { endpoint, probeRuntime, type DeletionEntry } from "../api";
import { authorizationHeader, isPublicSurface } from "./token";
import { dossierFilename } from "../shared/dossierName";
import { verifyPageBase, verifyPageUrl } from "./verifyLink";
import { LATO_BOLD, LATO_REGULAR } from "./pdfFont";

const PAGE = { width: 595.28, height: 841.89 }; // A4 at 72dpi
/**
 * The one line the dossier prints for an instrument outside the circle.
 *
 * The engine's reason for each instrument runs to 150-400 characters, and
 * most of them close with the same sentence: "reported as a cross-reference,
 * not as binding law". Sixty of those on one page is the wall the screen
 * stopped opening with, and paper has no disclosure to fold them behind - so
 * the body prints the trigger and the untrimmed reasons are printed once, in
 * the annex.
 */
export function instrumentLine(
  id: string,
  reason: string,
  name?: string,
): string {
  const short =
    FRAMEWORK_SHORT[id as keyof typeof FRAMEWORK_SHORT] ?? name ?? id;
  return `${short} - ${gistOf(reason)}`;
}

/** The annex's rows: the instrument, and the engine's own untrimmed reason. */
export function reasoningAnnex(
  excluded: { id: string; name: string; reason: string }[],
): { name: string; text: string }[] {
  return excluded.map((item) => ({
    name: FRAMEWORK_SHORT[item.id as keyof typeof FRAMEWORK_SHORT] ?? item.name,
    text: item.reason,
  }));
}
export const MARGIN = 48;
const BOTTOM = 48;

/**
 * The manual annex, as the dossier prints it.
 *
 * Structurally the same shape the console reads from the engine
 * (api.AttestationView), stated here rather than imported so the PDF module
 * keeps depending on the shared types instead of on the HTTP client.
 */
export interface AttestationAnnexView {
  entries: Attestation[];
  seal: { root: string; sealedAt: string; intact: boolean } | null;
  score: AttestedScore;
}

type Doc = import("jspdf").jsPDF;

type RGB = [number, number, number];

/** The key/value columns' geometry, named so the layout can be asserted. */
const KV = { keyWidth: 150, gap: 12, lineHeight: 12 };

/**
 * The two columns of a key/value row, wrapped to their own widths.
 *
 * Split out from the drawing code because the defect it replaces was invisible
 * to every assertion this file had: the key was drawn on one unwrapped line at
 * the left margin while the value began 150pt in, so a long key printed
 * straight through its value. A pure function over a text measurer can be held
 * to that rule by a test, which the drawing loop could not.
 */
export function kvColumns(
  measure: { splitTextToSize(text: string, width: number): string[] },
  key: string,
  value: string,
): { keys: string[]; values: string[]; keyWidth: number; valueWidth: number } {
  return {
    keys: measure.splitTextToSize(key, KV.keyWidth - KV.gap),
    values: measure.splitTextToSize(
      value,
      PAGE.width - MARGIN * 2 - KV.keyWidth,
    ),
    keyWidth: KV.keyWidth,
    valueWidth: PAGE.width - MARGIN * 2 - KV.keyWidth,
  };
}

/**
 * Where a column's text begins, header and body alike.
 *
 * The header used to be drawn at the column's own edge while the cells were
 * inset four points from it, so every left-aligned column printed its label
 * four points left of the values it named: on the crawl table "PAGE" hung
 * outside the paths underneath it and the column read as shifted. Both paths
 * ask this function now, so a label and its values cannot drift apart.
 */
export function columnAnchor(
  columns: { width: number; align?: "left" | "right" }[],
  index: number,
  inset = 4,
): { x: number; align: "left" | "right"; width: number } {
  const column = columns[index];
  const before = columns
    .slice(0, index)
    .reduce((sum, entry) => sum + entry.width, 0);
  const align = column?.align ?? "left";
  const width = column?.width ?? 0;
  return {
    x:
      MARGIN +
      before +
      (align === "right" ? Math.max(inset, width - inset) : inset),
    align,
    width,
  };
}

/** A table's total width, so its column budget can be asserted, not eyeballed. */
export function tableWidth(columns: { width: number }[]): number {
  return columns.reduce((sum, column) => sum + column.width, 0);
}

/** The two questions a table asks of its document: how wide is this text, and
 *  where may it break. jsPDF answers both; the tests answer them with a stub. */
export interface TextMeasure {
  splitTextToSize(text: string, width: number): string[];
  getTextWidth?(text: string): number;
}

/** Where a path may break: after a separator, never inside a number.
 *
 * jsPDF's own splitter hard-splits a long token at the pixel that overflows, so
 * a crawl path printed "/exhibit-1-202" on one line and "4-02" on the next.
 * On paper that reads as a row of its own — an empty status column, an empty
 * size — and a reader checking the table against the site finds a path that
 * does not exist. Breaking after "/" or "-" keeps every continuation line a
 * whole segment, which is what makes the wrap legible as one row.
 */
export function wrapTextOnBreaks(
  measure: TextMeasure,
  text: string,
  width: number,
): string[] {
  const raw = String(text ?? "");
  if (!raw) return [""];
  const widthOf = measure.getTextWidth
    ? (value: string) => measure.getTextWidth!(value)
    : null;
  if (!widthOf) return measure.splitTextToSize(raw, width) as string[];

  /** Split after a separator, keeping the separator on the line it closes. */
  const breakAfter = (value: string, separator: RegExp): string[] => {
    const out: string[] = [];
    for (const part of value.split(separator)) {
      const bare = part.replace(/\s+$/, "");
      if (!bare) continue;
      if (/^[/\s-]+$/.test(part) && out.length) out[out.length - 1] += part;
      else out.push(part);
    }
    return out;
  };

  /* Slashes first, hyphens only where a single path segment is still wider
     than the column: "/terms-conditions/squish-coco-testcenter/" then
     "exhibit-1-2024-02" is a path a reader can retype, where "exhibit-1-" and
     "2024-02" is two numbers that look like two rows. */
  const units: string[] = [];
  for (const segment of breakAfter(raw, /(?<=\/)/)) {
    if (widthOf(segment) <= width) {
      units.push(segment);
      continue;
    }
    units.push(...breakAfter(segment, /(?<=[-\s])/).filter((part) => part));
  }

  const lines: string[] = [];
  let line = "";

  const pushWhole = (unit: string) => {
    const pieces = measure.splitTextToSize(unit, width) as string[];
    lines.push(...pieces.slice(0, -1));
    line = pieces[pieces.length - 1] ?? "";
  };

  for (const unit of units) {
    if (!line) {
      if (widthOf(unit) <= width) line = unit;
      else pushWhole(unit);
      continue;
    }
    if (widthOf(line + unit) <= width) {
      line += unit;
      continue;
    }
    lines.push(line.replace(/\s+$/, ""));
    line = "";
    if (widthOf(unit) <= width) line = unit;
    else pushWhole(unit);
  }
  const tail = line.replace(/\s+$/, "");
  if (tail) lines.push(tail);
  return lines.length ? lines : [raw];
}

/** One row, measured: its wrapped cells, how many lines it needs and how tall
 *  its band is. The table draws from this and nothing else, so a row can never
 *  be allocated one line's height while carrying two lines of text. */
export function measureRow(
  measure: TextMeasure,
  cells: string[],
  columns: { width: number }[],
  size: number,
): { lines: string[][]; count: number; height: number } {
  const lines = columns.map((column, index) =>
    wrapTextOnBreaks(measure, String(cells[index] ?? ""), column.width - 8),
  );
  const count = Math.max(1, ...lines.map((cell) => cell.length));
  const lineHeight = size + 3.2;
  /* Two points of air under a wrapped row: without it the last line sits on
     the hairline that closes the band, which is the other half of what made a
     two-line path look like two rows. */
  const height = count * lineHeight + (count > 1 ? 2 : 0);
  return { lines, count, height };
}

const INK: RGB = [29, 29, 31];
const INK_2: RGB = [90, 90, 95];
const LABEL: RGB = [120, 120, 126];
const FAINT: RGB = [150, 150, 155];
const TRACK: RGB = [232, 232, 236];

/* The screen report's verdict language, on paper. Same hues, printed
   weights: the fill colours are the ones the browser draws, and the tints
   are their wash backgrounds for chips. Typed with literal keys because
   indexed access on a Record would make every lookup possibly undefined. */
const VERDICT_FILL: { pass: RGB; warn: RGB; fail: RGB; na: RGB; neutral: RGB } =
  {
    pass: [0, 167, 106],
    warn: [183, 110, 0],
    fail: [179, 38, 30],
    na: [90, 90, 95],
    neutral: [90, 90, 95],
  };

const VERDICT_TINT: { pass: RGB; warn: RGB; fail: RGB; na: RGB; neutral: RGB } =
  {
    pass: [230, 246, 240],
    warn: [252, 243, 224],
    fail: [253, 236, 234],
    na: [240, 240, 242],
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

/**
 * A crawl row's page, as a reader recognises it.
 *
 * The full URL repeats the same host down a column and pushes the distinguishing
 * part — `/privacy-policy/` — off the right edge. Query strings are kept, since
 * a parameterised page is a different page.
 */
function pathOf(href: string): string {
  try {
    const url = new URL(href);
    return `${url.pathname}${url.search}` || "/";
  } catch {
    return href;
  }
}

class Writer {
  y = MARGIN;
  constructor(
    private doc: Doc,
    private language: DossierLanguage = "en",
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

  /**
   * A section rule and its heading, or neither.
   *
   * Drawn separately, a rule that fits the page and a heading that does not
   * left a hairline at the foot of the page with its heading overleaf — a mark
   * that names nothing, and the last thing a reader sees before turning.
   */
  ruleHeading(text: string, size = 13) {
    this.pageBreakIfNeeded(12 + size + 21);
    this.rule();
    this.heading(text, size);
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
    this.doc.text(text.toLocaleUpperCase(this.language), MARGIN, this.y);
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

  /**
   * A two-column key/value block.
   *
   * Both columns wrap, and the row is as tall as the taller side. The key used
   * to be drawn unwrapped on one line while the value began 150pt in, so a key
   * wider than its column — "Plain-HTTP subresources on an HTTPS page" is one,
   * and German is longer still — ran straight through the value and the two
   * printed on top of each other. The row is measured and kept together, so a
   * key is never left on one page with its value on the next.
   */
  kv(rows: [string, string][]) {
    for (const [key, value] of rows) {
      this.doc.setFont("Lato", "normal");
      this.doc.setFontSize(9);
      const columns = kvColumns(this.doc, key, value);
      const height =
        Math.max(columns.keys.length, columns.values.length) * KV.lineHeight;
      this.pageBreakIfNeeded(height + 2);

      for (
        let line = 0;
        line < columns.keys.length || line < columns.values.length;
        line += 1
      ) {
        const keyLine = columns.keys[line];
        if (keyLine !== undefined) {
          this.doc.setFont("Lato", "normal");
          this.doc.setFontSize(9);
          this.doc.setTextColor(120, 120, 126);
          this.doc.text(keyLine, MARGIN, this.y);
        }
        const valueLine = columns.values[line];
        if (valueLine !== undefined) {
          this.doc.setFont("Lato", "normal");
          this.doc.setFontSize(9);
          this.doc.setTextColor(29, 29, 31);
          this.doc.text(valueLine, MARGIN + columns.keyWidth, this.y);
        }
        this.y += KV.lineHeight;
      }
      this.y += 1;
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

  /**
   * A table whose header follows the rows onto a new page.
   *
   * Every table in this dossier can outlive a page — a 25-page crawl is 25
   * rows — and a continuation page with unlabelled columns is a page a reader
   * has to decode. The header is redrawn with the first row of each page, and
   * the hairlines are drawn per row rather than per table because a table
   * split across pages has no single bottom edge to draw.
   */
  table(
    columns: { label: string; width: number; align?: "left" | "right" }[],
    rows: string[][],
    size = 8.5,
    title?: string,
  ) {
    const doc = this.doc;
    const lineHeight = size + 3.2;
    const headerHeight = 15;

    const drawTitle = (text: string) => {
      doc.setFont("Lato", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...LABEL);
      doc.text(text.toLocaleUpperCase(this.language), MARGIN, this.y);
      this.y += 14;
    };

    const head = () => {
      doc.setFont("Lato", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(...LABEL);
      columns.forEach((column, index) => {
        const anchor = columnAnchor(columns, index);
        doc.text(
          column.label.toLocaleUpperCase(this.language),
          anchor.x,
          this.y,
          { align: anchor.align },
        );
      });
      this.y += 5;
      doc.setDrawColor(210, 210, 216);
      doc.setLineWidth(0.6);
      doc.line(MARGIN, this.y, PAGE.width - MARGIN, this.y);
      this.y += 10;
    };

    /* A table that outlives a page resumes at the top of the next one, and the
       label that named it stays behind with the page it started on: page six
       carried six column headings that said nothing about what they headed. The
       title is repeated with a continuation mark, and a table given no title
       says it is a continuation in words rather than leaving the reader to
       infer it from the absence of a heading. */
    const open = (continuation: boolean) => {
      if (title) {
        const label = continuation
          ? title + " " + dossierText(this.language, "pdf.continued")
          : title;
        drawTitle(label);
      } else if (continuation) {
        doc.setFont("Lato", "normal");
        doc.setFontSize(7);
        doc.setTextColor(...LABEL);
        doc.text(
          dossierText(this.language, "pdf.tableContinued"),
          MARGIN,
          this.y,
        );
        this.y += 12;
      }
      head();
    };

    /* A header is only drawn when a row can follow it. A page that ends with
       column labels and no rows beneath them shows the shape of an answer it
       never gives. */
    this.pageBreakIfNeeded((title ? 14 : 0) + headerHeight + lineHeight);
    open(false);
    for (const cells of rows) {
      doc.setFont("Lato", "normal");
      doc.setFontSize(size);
      const measured = measureRow(doc, cells, columns, size);
      if (this.y + measured.height > this.limit) {
        doc.addPage();
        this.y = MARGIN;
        open(true);
      }
      doc.setFont("Lato", "normal");
      doc.setFontSize(size);
      measured.lines.forEach((cell, index) => {
        const anchor = columnAnchor(columns, index);
        cell.forEach((line, lineIndex) => {
          /* The first line is the row; every line after it is the same row
             continued, so it is indented and dimmed rather than printed as
             another entry with empty columns beside it. */
          const indent = lineIndex > 0 && anchor.align === "left" ? 6 : 0;
          const colour: RGB = lineIndex === 0 ? [48, 48, 52] : INK_2;
          doc.setTextColor(...colour);
          doc.text(line, anchor.x + indent, this.y + lineIndex * lineHeight, {
            align: anchor.align,
          });
        });
      });
      this.y += measured.height;
      doc.setDrawColor(238, 238, 241);
      doc.setLineWidth(0.5);
      doc.line(MARGIN, this.y + 2, PAGE.width - MARGIN, this.y + 2);
      this.y += 6;
    }
    this.y += 4;
  }

  /**
   * A scannable QR code, drawn as filled squares rather than an image.
   *
   * Vector, not a raster: the code stays crisp at any print resolution and at
   * any size, which is the whole point of printing one. The encoder is asked
   * for error correction M — enough redundancy for a sheet that gets folded or
   * photocopied, without inflating the module count. Returns the drawn size,
   * or 0 when the payload could not be encoded (an over-long URL), so the
   * caller can fall back to the address alone instead of printing a broken
   * code that looks like a working one.
   */
  qr(x: number, y: number, size: number, text: string): number {
    const doc = this.doc;
    let code: ReturnType<typeof qrcodeFactory>;
    try {
      code = qrcodeFactory(0, "M");
      code.addData(text);
      code.make();
    } catch {
      return 0;
    }
    const count = code.getModuleCount();
    const cell = size / (count + 8); // 4-module quiet zone, as the spec requires
    doc.setFillColor(255, 255, 255);
    doc.rect(x, y, size, size, "F");
    doc.setFillColor(29, 29, 31);
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (!code.isDark(row, col)) continue;
        // Grown by a hair so adjacent modules meet: at print size a shared
        // edge between two hairlines can leave a white seam a scanner reads
        // as a broken code.
        doc.rect(
          x + cell * (col + 4),
          y + cell * (row + 4),
          cell + 0.15,
          cell + 0.15,
          "F",
        );
      }
    }
    return size;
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
 * How much of the site the crawl actually read.
 *
 * The denominator is the largest honest one available: the crawler's own count
 * of candidate pages, the number of requests it made, or the pages it managed
 * to keep. A sample frozen before `discovered` existed carries only the second
 * and third, and a report must not divide by a number it does not have.
 *
 * Clamped at 1 because a redirect can make one request out of two URLs that
 * both count as read, and a coverage bar past its own end reads as a drawing
 * bug rather than as the edge case it is.
 */
export function coverageOf(crawl: AuditResult["crawl"]): {
  read: number;
  discovered: number;
  coverage: number;
} {
  const read = crawl.pages.length;
  const discovered = Math.max(crawl.discovered ?? 0, crawl.requested, read);
  return {
    read,
    discovered,
    coverage: discovered ? Math.min(1, read / discovered) : 1,
  };
}

/**
 * The pixel size of a PNG, read out of its IHDR chunk.
 *
 * Read from the header rather than by decoding the image, because the aspect
 * ratio is all the layout needs and decoding every capture twice — once to
 * measure it, once to draw it — is work done on the thread that is also
 * holding the report open. The signature is checked first: bytes that are not
 * a PNG must not be measured as one, or a 404 page would be sized as an image
 * and drawn as a grey rectangle.
 */
export function pngSize(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24) return null;
  for (const [index, byte] of signature.entries()) {
    if (bytes[index] !== byte) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Whether a control's own words name this page.
 *
 * The dossier prints, under each capture, the open controls that refer to that
 * page — and the only honest way to decide which those are is to read what the
 * controls already say: their evidence and their detail, as the engine wrote
 * them. Nothing is inferred from the framework, the severity or the phase, so a
 * control appears under a picture only where its own text carries the address,
 * and a reader who doubts the link can find the same URL in the finding.
 *
 * The path alone is matched only when it is deeper than the root, because every
 * page's path starts at `/` and matching that would put every control under
 * every capture.
 */
export function namesPage(text: string, pageUrl: string): boolean {
  const bare = pageUrl.replace(/\/+$/, "");
  if (bare && text.includes(bare)) return true;
  let path: string;
  try {
    path = new URL(pageUrl).pathname.replace(/\/+$/, "");
  } catch {
    return false;
  }
  return path.length > 1 && text.includes(path);
}

/**
 * What the two visibility readings say about the refusal.
 *
 * Four answers, and the fourth is why this is a function rather than a
 * condition inside the layout. `applied` needs both readings: an interface that
 * was on screen before the decline and is gone after it is a refusal the site
 * honoured. `stillThere` is the opposite defect and needs one. `unseen` is the
 * honest remainder — a consent manager that paints nothing in the captured
 * viewport on this host, where the two photographs are identical and the only
 * evidence is the request record. `null` is an unmeasured refusal, and printing
 * any of the three verdicts over it would be an assertion the audit did not
 * make.
 */
export function rejectVerdict(
  timing: AuditResult["consent"]["timing"],
): "applied" | "stillThere" | "unseen" | null {
  const after = timing?.reject?.bannerStillVisible;
  if (after === true) return "stillThere";
  if (after === false)
    return timing?.bannerVisibleBefore === true ? "applied" : "unseen";
  return null;
}

/** A capture, as the bytes this document can draw. */
interface CaptureImage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Read one capture back from the engine that took it.
 *
 * The images live on the host that ran the audit, next to the record rather
 * than inside it, so a report built anywhere else has to fetch them. Every
 * failure — the record was evicted, the store was cleared, the deployment has
 * no engine behind it, the bytes are not a PNG — is reported as `null` and
 * counted by the caller, because a dossier that quietly printed six of seven
 * captures would be read as an audit that took six.
 *
 * The operator token rides along, and it has to: a deployed engine answers 401
 * to everything but health, the download echo and the two public links, and
 * captures of a customer's pages are exactly what that gate is for. Without the
 * header every capture would come back 401 and the section would report them
 * all as unreadable, on the one deployment where they exist.
 */
async function loadCapture(
  auditId: string,
  file: string,
  shareToken?: string,
): Promise<CaptureImage | null> {
  try {
    /* A dossier exported from a share link is read by somebody who has no
       operator token. The link is the credential on that path, and it is the
       only one it can be: the export button sits on the page the share reader
       is already looking at. */
    const url = shareToken
      ? endpoint(
          `/api/share/${encodeURIComponent(shareToken)}/captures/${encodeURIComponent(file)}`,
        )
      : endpoint(
          `/api/audits/${encodeURIComponent(auditId)}/screenshots/${encodeURIComponent(file)}`,
        );
    const response = await fetch(url, {
      cache: "no-store",
      headers: shareToken ? undefined : authorizationHeader(),
    });
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const size = pngSize(bytes);
    if (!size) return null;
    return { dataUrl: `data:image/png;base64,${toBase64(bytes)}`, ...size };
  } catch {
    return null;
  }
}

/**
 * base64 of a byte array, in chunks.
 *
 * Chunked because the tree-shaken one-liner — `String.fromCharCode(...bytes)` —
 * puts an argument per byte on the call stack, and a capture is a few hundred
 * thousand of them. The same helper carries the finished dossier back out to
 * the delivery endpoint, which is why it has one implementation.
 */
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return btoa(binary);
}

/** Cap on the captures printed on paper. A dossier is a briefing, not an album. */
const CAPTURES_SHOWN = 6;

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
/** Operator branding applied to the cover and the PDF metadata. */
export interface PdfBranding {
  title?: string;
  accentHex?: string;
  logoDataUrl?: string;
}

function hexToRgb(value?: string): RGB | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(value ?? "");
  if (!match?.[1]) return null;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function paleTint(rgb: RGB): RGB {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * 0.88),
    Math.round(rgb[1] + (255 - rgb[1]) * 0.88),
    Math.round(rgb[2] + (255 - rgb[2]) * 0.88),
  ];
}

function logoFromDataUrl(
  value?: string,
): { data: string; format: "PNG" | "JPEG" } | null {
  const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(value ?? "");
  if (!match?.[2]) return null;
  return {
    data: match[2],
    format: match[1]?.toLowerCase() === "png" ? "PNG" : "JPEG",
  };
}

async function buildDossier(
  result: AuditResult,
  localeLabel = "en",
  refusals: RestoreRefusal[] = [],
  baseline: AuditResult | null = null,
  /** The store's median, when the caller has it. `null` prints nothing rather
   *  than inventing a comparison — an offline export has no store to ask. */
  benchmark: { count: number; median: number } | null = null,
  /** Earlier dossiers of this site the engine removed, newest first. Empty
   *  prints nothing: a heading over no rows would read as "we looked and found
   *  nothing", and an offline export has no trail to ask. */
  priorDeletions: DeletionEntry[] = [],
  /** The manual annex, when a person filed at least one outcome. Null prints
   *  nothing rather than an empty section: a heading over no rows would read as
   *  "we looked and found nothing", which is a claim about the client's own
   *  paperwork rather than about the audit. */
  annex: AttestationAnnexView | null = null,
  /** The share link this dossier was opened through, when it was one. */
  shareToken?: string,
  /** Whether the annex could not be read before this copy was printed. A
   *  failed read is not the same fact as an empty annex, and the difference is
   *  printed: see attestation.pdfUnreadable. */
  annexUnreadable = false,
  branding: PdfBranding | null = null,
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

  // The dossier's own language. `translate` falls back to English for a key
  // this edition has not translated, and the findings themselves stay in
  // English because they quote the instruments verbatim.
  const language = normalizeDossierLanguage(localeLabel);
  const locale: Locale = "en";
  const t = (key: string) => dossierText(language, key);
  const vLabel = (verdict: AuditResult["scorecard"]["verdict"]): string =>
    dossierText(language, `verdict.${verdict}`);
  const sLabel = (severity: Severity): string =>
    dossierText(language, `severity.${severity}`);
  const w = new Writer(doc, language);

  // Cover: the letterhead the screen report opens with, so the paper answers
  // the same question first — whose site is this — before it answers what
  // the verdict is.
  const host = hostnameOf(result.target);
  /* Same two hues, same hash, as the screen's monogram: the stand-in face
     must not borrow the colours that mean pass or fail. */
  const hue = [...host].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2;
  const customAccent = hexToRgb(branding?.accentHex);
  const vivid: RGB =
    customAccent ?? (hue === 0 ? [64, 99, 222] : [124, 58, 237]);
  const monogramTint: RGB = customAccent
    ? paleTint(customAccent)
    : hue === 0
      ? [238, 242, 255]
      : [246, 241, 255];
  const customTitle = branding?.title?.trim() || null;

  doc.setFont("Lato", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...LABEL);
  // `toUpperCase`, not the locale-aware variant: the letterhead carries the
  // product's name, and a Turkish locale upper-cases the i in "AuditForWhat" into
  // an İ — a misspelled brand on the first line of a paid document.
  doc.text((customTitle ?? t("pdf.letterhead")).toUpperCase(), MARGIN, w.y);
  w.y += 22;

  const logo = logoFromDataUrl(branding?.logoDataUrl);
  let logoDrawn = false;
  if (logo) {
    try {
      doc.addImage(logo.data, logo.format, MARGIN, w.y - 15, 40, 40);
      logoDrawn = true;
    } catch {
      logoDrawn = false;
    }
  }
  if (!logoDrawn) {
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
  }

  doc.setFontSize(15);
  doc.setTextColor(...INK);
  doc.text(host, MARGIN + 52, w.y);
  doc.setFont("Lato", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_2);
  doc.text(result.canonicalUrl, MARGIN + 52, w.y + 14);

  /* White-label: an agency's client should not have to learn which tool the
     agency uses. The provider is the party the audit was filed by, so it is
     already on the record — the signature line and the footer are the only two
     places the engine's own name used to appear on somebody else's document. */
  const brand = result.provider?.name?.trim() || null;
  if (brand) {
    doc.setFont("Lato", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...FAINT);
    doc.text(
      t("pdf.preparedBy").replace("{provider}", brand),
      MARGIN + 52,
      w.y + 27,
    );
  }

  // Document identity, right-aligned — the three fields the screen
  // letterhead carries.
  const right = PAGE.width - MARGIN;
  const meta: [string, string][] = [
    [t("masthead.auditId").toLocaleUpperCase(language), result.id],
    [
      t("masthead.finished").toLocaleUpperCase(language),
      new Date(result.finishedAt).toLocaleString(language),
    ],
    [
      t("masthead.duration").toLocaleUpperCase(language),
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
  const verdictText = vLabel(result.scorecard.verdict).toLocaleUpperCase(
    language,
  );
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
    [VERDICT_FILL.pass, `${verdictCounts.pass} ${vLabel("pass")}`],
    [VERDICT_FILL.warn, `${verdictCounts.warn} ${vLabel("warn")}`],
    [VERDICT_FILL.fail, `${verdictCounts.fail} ${vLabel("fail")}`],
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
    label: sLabel(severity),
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
      `${new Date(result.startedAt).toLocaleString(language)} - ${new Date(result.finishedAt).toLocaleString(language)}`,
    ],
    [
      t("pdf.hosting"),
      `${result.infrastructure.country ?? t("pdf.unknown")} (${result.infrastructure.countryCode ?? "--"}), ${result.infrastructure.hostingRegion}`,
    ],
    ...(result.territoriality.declaredRegion
      ? ([
          [
            t("pdf.declaredRegion"),
            t(`region.${result.territoriality.declaredRegion}`),
          ],
        ] as [string, string][])
      : []),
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

  /*
   * Two pages are reserved here and painted at the very end.
   *
   * Contents and the executive summary both need facts the report does not
   * have yet: the page each section landed on, and where each finding is
   * discussed. Drawing them first would mean guessing those numbers, which is
   * how a contents page ends up wrong in exactly the file that is meant to be
   * navigable. jsPDF lets a page be revisited, so the space is taken now and
   * filled once the body has been laid out — a two-pass document with no
   * second rendering.
   */
  const toc: { title: string; page: number }[] = [];
  /** Where each instrument's section starts, so a finding can link to it. */
  const frameworkPages: Record<string, number> = {};
  const pageNow = () => doc.getCurrentPageInfo().pageNumber;
  const mark = (title: string) => toc.push({ title, page: pageNow() });

  doc.addPage();
  const contentsPage = pageNow();
  doc.addPage();
  const summaryPage = pageNow();
  // A third page, because reserving is not the same as consuming: without this
  // the body draws on the summary's reserved sheet, and the painted summary then
  // lands underneath the territoriality section.
  doc.addPage();
  w.y = MARGIN;

  /** Long remediation text belongs in the findings section, not the summary. */
  const clip = (text: string, max: number) =>
    text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

  const severityOrder = ["critical", "high", "medium", "low", "info"];
  const openFindings = result.frameworks
    .filter((framework) => framework.binding)
    .flatMap((framework) =>
      framework.findings.map((finding) => ({ finding, framework })),
    )
    .filter(({ finding }) => finding.verdict !== "pass")
    .sort(
      (a, b) =>
        severityOrder.indexOf(a.finding.severity) -
          severityOrder.indexOf(b.finding.severity) ||
        (a.finding.verdict === "fail" ? 0 : 1) -
          (b.finding.verdict === "fail" ? 0 : 1),
    );
  const worst = openFindings.slice(0, 6);

  /*
   * What changed since the previous audit.
   *
   * The console has carried this since the comparison work, and `shared/drift`
   * says in its own header that the same answer is used three ways: on screen,
   * in the dossier, and in the notification. The dossier was the missing third:
   * a client holding the paper could see the score but not that it had moved,
   * and the regression that a scheduled re-run caught — a tracker that came
   * back, a reject control that was relabelled — was invisible in the document
   * that gets forwarded and filed. It is printed here, in the same order the
   * screen reads it, from the same two functions, so paper and screen cannot
   * disagree about one client's week.
   *
   * A first audit has no baseline, and then the block is not drawn at all: an
   * empty comparison would read as "nothing changed", which is a claim about a
   * site nobody has measured twice.
   */
  if (baseline) {
    w.ruleHeading(t("compare.title"));
    mark(t("compare.title"));
    w.body(
      `${t("compare.baseline")}: ${new Date(baseline.finishedAt).toLocaleString(language)} · ${baseline.canonicalUrl}`,
      9,
      [70, 70, 74],
    );
    // The lines come from `compare.ts`, the same builders the screen uses: the
    // paper and the page cannot describe one client's week differently.
    w.kv(changeRows(baseline, result, t));
    for (const line of changeBullets(baseline, result, t)) w.bullet(line, 9);
  }

  w.ruleHeading(t("section.territoriality"));
  mark(t("section.territoriality"));
  w.body(result.territoriality.principle);
  if (result.territoriality.declaredRegion) {
    w.body(
      t("territoriality.declared")
        .replace(
          "{region}",
          t(`region.${result.territoriality.declaredRegion}`),
        )
        .replace("{hosting}", result.infrastructure.hostingRegion),
    );
  }
  for (const reason of result.territoriality.reasoning.slice(0, 8))
    w.bullet(reason, 9.5);
  if (result.territoriality.excluded.length) {
    w.y += 4;
    w.label(t("territoriality.excluded"));
    for (const item of result.territoriality.excluded) {
      w.bullet(instrumentLine(item.id, item.reason, item.name), 9.5);
    }
    w.y += 2;
    w.body(
      t("pdf.reasoningShort").replace(
        "{n}",
        String(result.territoriality.excluded.length),
      ),
      8.5,
      [110, 110, 116],
    );
  }

  /*
   * Scope and coverage.
   *
   * The first question a reader — or an opposing lawyer — asks of an audit is
   * how much of the site was actually looked at, and the honest answer used to
   * be buried in the limitations list. It is now a section with its own bar:
   * pages read against pages found, then every page by name. A report that
   * read six pages of a six-page site is stronger than one that read six of
   * forty, but only the second can be described as partial, and the reader
   * should be able to see which one they are holding.
   */
  w.ruleHeading(t("dossier.scope"));
  mark(t("dossier.scope"));
  const readPages = result.crawl.pages;
  const { discovered, coverage } = coverageOf(result.crawl);
  doc.setFont("Lato", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text(
    t("dossier.coverage").replace(
      "{pct}",
      String(Math.round(Math.min(1, coverage) * 100)),
    ),
    MARGIN,
    w.y,
  );
  w.y += 10;
  w.meter(MARGIN, w.y, PAGE.width - MARGIN * 2, coverage, tone("warn"), 8);
  w.y += 20;
  w.kv([
    [t("dossier.pagesDiscovered"), String(discovered)],
    [t("dossier.pagesRequested"), String(result.crawl.requested)],
    [t("dossier.pagesRead"), String(readPages.length)],
    [
      t("crawl.robots"),
      result.crawl.robots.fetched
        ? result.crawl.robots.disallowsForUs.length
          ? `${t("headers.present")} - ${result.crawl.robots.disallowsForUs.length} ${t("pdf.disallows")}`
          : t("crawl.robotsRespected")
        : t("crawl.robotsAbsent"),
    ],
    [t("crawl.waf"), result.crawl.waf ?? t("pdf.notFound")],
  ]);
  if (discovered > readPages.length) {
    w.body(
      t("dossier.pagesSkipped").replace(
        "{n}",
        String(discovered - readPages.length),
      ),
      9,
      [110, 110, 116],
    );
  }
  if (readPages.length) {
    w.table(
      [
        { label: t("dossier.colPage"), width: 214 },
        { label: t("dossier.colStatus"), width: 42 },
        { label: t("dossier.colTransport"), width: 66 },
        { label: t("dossier.colSize"), width: 58, align: "right" },
        { label: t("dossier.colTime"), width: 52, align: "right" },
        { label: t("dossier.colDepth"), width: 42, align: "right" },
      ],
      readPages.map((page) => [
        pathOf(page.url),
        page.status ? String(page.status) : "--",
        page.transport === "browser"
          ? t("pdf.transportBrowser")
          : t("pdf.transportHttp"),
        `${Math.max(1, Math.round(page.bytes / 1024))} kB`,
        `${Math.round(page.ms)} ms`,
        String(page.depth),
      ]),
      8.5,
      t("dossier.pagesTable"),
    );
  }

  w.ruleHeading(t("pdf.blocking"));
  mark(t("pdf.blocking"));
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
        sLabel(finding.severity).toLocaleUpperCase(language),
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

  /*
   * Visual evidence.
   *
   * The rest of this dossier asks the reader to take its word for what a page
   * looked like: a banner above the fold, a decline control drawn smaller than
   * the accept control, a document that rendered at all. A capture settles that
   * class of question in one glance, which is why the pages carrying the most
   * consequential findings are the pages opened in a real browser.
   *
   * Each picture is printed with what it is evidence of rather than as a plate:
   * the pass that took it, the page's address, and the open controls whose own
   * text names that page. Where no control names the page, the line says so and
   * the capture stands as proof the page rendered as shown; inventing a link
   * from the framework or the severity would be the one thing a dossier cannot
   * do. A capture the host no longer holds is counted rather than skipped,
   * because a silently missing picture is indistinguishable from one that was
   * never taken.
   */
  const captureRows = readPages.flatMap((page) =>
    capturesOf(page).map((capture) => ({ page, capture })),
  );
  const browserRan = Boolean(
    result.accessibility.axe?.ran || result.consent.timing?.ran,
  );
  const images = new Map<string, CaptureImage>();
  if (
    captureRows.length > 0 &&
    (shareToken || (await probeRuntime()) === "live")
  ) {
    const loaded = await Promise.all(
      captureRows.map(({ capture }) =>
        loadCapture(result.id, capture.file, shareToken),
      ),
    );
    captureRows.forEach(({ capture }, index) => {
      const image = loaded[index];
      if (image) images.set(capture.file, image);
    });
  }

  /** The open controls that name a page in their own evidence. */
  const citesOf = (pageUrl: string) =>
    bindingFrameworks
      .flatMap((framework) => framework.findings)
      .filter(
        (finding) =>
          finding.verdict !== "pass" &&
          namesPage(
            [finding.detail, ...(finding.evidence ?? [])].join(" "),
            pageUrl,
          ),
      )
      .sort(
        (a, b) =>
          severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity),
      );

  /*
   * Worst-cited page first, then the order the passes met it — so the refusal
   * is printed after the visit it refused rather than instead of it. The pair
   * is the point: a reader who is told that a decline was recorded can see
   * what the visitor was left with.
   */
  const rankedCaptures = captureRows
    .map((row, order) => ({ ...row, order, cites: citesOf(row.page.url) }))
    .sort((a, b) => {
      const rank = (row: { cites: { severity: string }[] }) =>
        row.cites[0] ? severityOrder.indexOf(row.cites[0].severity) : 99;
      return rank(a) - rank(b) || a.order - b.order;
    })
    .slice(0, CAPTURES_SHOWN);

  /** What the picture is, in the terms of the pass that took it. */
  const provenanceOf = (source: PageCapture["source"]) =>
    source === "consent"
      ? t("pdf.captureConsent")
      : source === "consent-reject"
        ? t("pdf.captureReject")
        : source === "a11y"
          ? t("pdf.captureA11y")
          : t("pdf.captureTransport");

  const captureLine = (text: string, size: number, colour: RGB) => {
    doc.setFont("Lato", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...colour);
    for (const line of doc.splitTextToSize(
      text,
      PAGE.width - MARGIN * 2,
    ) as string[]) {
      w.pageBreakIfNeeded(size + 4);
      doc.text(line, MARGIN, w.y);
      w.y += size + 3.2;
    }
  };

  w.ruleHeading(t("section.captures"));
  mark(t("section.captures"));
  w.body(t("captures.note"), 9.5, [70, 70, 74]);

  let notPrinted = captureRows.length - images.size;
  if (captureRows.length === 0) {
    w.body(
      browserRan ? t("pdf.captureNoneHeld") : t("pdf.captureNoneBrowser"),
      9.5,
      [110, 110, 116],
    );
  } else {
    const contentWidth = PAGE.width - MARGIN * 2;
    /** The last photograph printed, so a byte-identical second one is not. */
    let lastDrawn: { url: string; dataUrl: string } | null = null;
    for (const { page, capture, cites } of rankedCaptures) {
      const image = images.get(capture.file);
      if (!image) continue;
      /*
       * A consent manager that paints nothing on this host photographs the same
       * before and after, and the pair then carries one picture's worth of
       * pixels between two captions. Printing it twice would read as a
       * rendering fault; printing it once, with the second state's caption
       * saying the rendering was identical, is the same evidence stated once.
       */
      const identicalPicture =
        lastDrawn !== null &&
        lastDrawn.url === page.url &&
        lastDrawn.dataUrl === image.dataUrl;
      if (identicalPicture) {
        captureLine(t("pdf.captureIdentical"), 8.5, [110, 110, 116]);
      } else {
        // At the height ceiling a 16:10 viewport capture lands at 480pt of the
        // 499pt column, which is as large as a picture can be drawn without
        // pushing the caption onto its own page. One per half page, then: the
        // reader sees the whole width of what a visitor met, and two captures
        // still fit on a sheet.
        const scale = Math.min(contentWidth / image.width, 300 / image.height);
        const drawWidth = image.width * scale;
        const drawHeight = image.height * scale;
        w.pageBreakIfNeeded(drawHeight + 64);
        try {
          doc.addImage(
            image.dataUrl,
            "PNG",
            MARGIN,
            w.y,
            drawWidth,
            drawHeight,
          );
        } catch {
          // A capture jsPDF will not take is one more picture this document
          // does not print, and it must not take the whole export down with it.
          notPrinted += 1;
          continue;
        }
        doc.setDrawColor(222, 222, 226);
        doc.setLineWidth(0.5);
        doc.rect(MARGIN, w.y, drawWidth, drawHeight, "S");
        w.y += drawHeight + 9;
        lastDrawn = { url: page.url, dataUrl: image.dataUrl };
      }

      doc.setFont("Lato", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      doc.text(clip(page.title ?? pathOf(page.url), 92), MARGIN, w.y);
      doc.setFont("Lato", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...LABEL);
      // The status is the page's; the transport is deliberately not printed,
      // because a picture is always a browser render and a page read by the
      // plain fetch would otherwise be labeled "fetch" beside its own
      // screenshot — the provenance line below says which pass painted it.
      doc.text(
        page.status ? String(page.status) : "--",
        PAGE.width - MARGIN,
        w.y,
        { align: "right" },
      );
      w.y += 12;
      captureLine(page.url, 7.6, [150, 150, 155]);
      captureLine(provenanceOf(capture.source), 8.5, [70, 70, 74]);
      /*
       * When the picture was taken, in what layout, and the digest of the bytes
       * behind it.
       *
       * Everything else in this dossier is checkable — the ledger is
       * digest-chained and the seal re-verifies — and a photograph that carried
       * no such claim would be the one unaccountable thing on the page. The hash
       * is printed short and whole-hash-addressable (`sha256sum` on the file the
       * engine holds), because a full digest is eight lines of hex nobody reads
       * and the point is that the reader *can* check, not that the page proves
       * it for them.
       */
      const provenance = captureProvenanceLine(capture, locale, t);
      if (provenance) captureLine(provenance, 7.4, [150, 150, 155]);
      // Said out loud, because a blurred picture a reader does not know was
      // blurred is a picture they will read as unreadable rather than as
      // sanitised.
      const blurred = captureRedactionLine(capture, t);
      if (blurred) captureLine(blurred, 8.2, [70, 70, 74]);
      /*
       * And where the pass could not look, because that is the other half of the
       * same claim. A frame from another origin is painted into this picture,
       * no part of it is blurred, and a reader who is told only how many marks
       * were blurred will read the absence as a page that carried nothing.
       */
      const unread = captureUnseenLine(capture, t);
      if (unread) captureLine(unread, 8.2, [70, 70, 74]);
      if (capture.source === "consent-reject") {
        // The control as the page words it, so a reader can find the same
        // button in the picture above.
        const pressed = result.consent.timing?.reject?.label;
        if (pressed)
          captureLine(
            t("pdf.captureRejectControl").replace("{label}", pressed),
            8.5,
            [70, 70, 74],
          );
        /*
         * Was the refusal applied? The picture cannot answer that on its own: a
         * consent manager that paints nothing on this host photographs the same
         * before and after, and a reader would take the identical pair for a
         * refusal that changed nothing. The visibility measurement is printed
         * beside the image so the two are read together.
         */
        const verdict = rejectVerdict(result.consent.timing);
        if (verdict)
          captureLine(
            t(
              verdict === "stillThere"
                ? "pdf.captureRejectStillThere"
                : verdict === "applied"
                  ? "pdf.captureRejectApplied"
                  : "pdf.captureRejectUnseen",
            ),
            8.5,
            INK_2,
          );
      }
      const citedIds = cites
        .slice(0, 4)
        .map((finding) => `${finding.id} (${sLabel(finding.severity)})`);
      captureLine(
        cites.length
          ? `${t("pdf.captureCites")}: ${citedIds.join(", ")}${
              cites.length > citedIds.length
                ? ` +${cites.length - citedIds.length}`
                : ""
            }`
          : t("pdf.captureScope"),
        8.5,
        INK_2,
      );
      w.y += 6;
    }
  }
  if (notPrinted > 0) {
    w.body(
      t("pdf.captureMissing")
        .replace("{n}", String(notPrinted))
        .replace("{m}", String(captureRows.length)),
      9,
      [110, 110, 116],
    );
  }
  if (captureRows.length > rankedCaptures.length) {
    w.body(
      t("dossier.truncated")
        .replace("{n}", String(rankedCaptures.length))
        .replace("{m}", String(captureRows.length)),
      8.5,
      [120, 120, 126],
    );
  }

  // Framework by framework
  for (const framework of bindingFrameworks) {
    /* A framework used to claim a sheet of its own; the ones with few
       findings left most of it blank — the report ran seven pages longer
       than its text needed. The header block (rule, name, score, meter,
       composition) travels together, and the findings flow into whatever
       space the sheet has left. */
    w.pageBreakIfNeeded(96);
    w.ruleHeading(`${framework.name} (${framework.citation})`);
    mark(`${framework.short} - ${framework.name}`);
    frameworkPages[framework.id] = pageNow();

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
      `${composition.pass} ${vLabel("pass")} - ${composition.warn} ${vLabel("warn")} - ` +
        `${composition.fail} ${vLabel("fail")} - ${composition.manual} ${t("findings.manual")}`,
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
        `${finding.id} | ${finding.article} | ${sLabel(finding.severity)}`,
        MARGIN,
        w.y,
      );
      w.y += 11;
      doc.setFont("Lato", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...tone(finding.verdict));
      doc.text(`${vLabel(finding.verdict)} - ${finding.title}`, MARGIN, w.y);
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
  w.ruleHeading(t("section.trackers"));
  mark(t("section.trackers"));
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

  w.ruleHeading(t("section.consent"));
  mark(t("section.consent"));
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

  /*
   * The leakage readings, as three rows.
   *
   * One question asked through the three channels a visitor has: no
   * interaction, the decline control, and the browser's own opt-out header. A
   * dossier that printed only the channel the site passes would misrepresent
   * the site, and a reader comparing two audits needs the same three rows in
   * both.
   */
  if (result.consent.timing?.ran) {
    const gpc = result.consent.timing.gpc ?? null;
    const counted = (requests: number, cookies: number): string =>
      [
        requests ? t("leak.requests").replace("{n}", String(requests)) : null,
        cookies ? t("leak.cookies").replace("{n}", String(cookies)) : null,
      ]
        .filter(Boolean)
        .join(" · ") || t("leak.none");

    w.heading(t("leak.heading"), 11);
    w.kv([
      [
        t("leak.before"),
        counted(
          result.consent.timing.firedBeforeConsent.length,
          result.consent.preConsentCookies.length,
        ),
      ],
      [
        t("leak.afterReject"),
        result.consent.timing.reject?.clicked
          ? counted(result.consent.timing.reject.firedAfterReject.length, 0)
          : t("leak.unmeasured"),
      ],
      [
        t("leak.gpc"),
        !gpc
          ? t("leak.unmeasured")
          : gpc.honored
            ? t("leak.gpcHonored")
            : (result.consent.gpcSupported
                ? t("leak.gpcIgnored")
                : t("leak.gpcUnpromised")
              )
                .replace("{n}", String(gpc.requests.length))
                .replace("{m}", String(gpc.cookies.length)),
      ],
    ]);
  }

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

  /*
   * Cookie inventory.
   *
   * The measurement existed and reached the screen only as a count inside a
   * finding. A cookie table is the single most-requested page in a real
   * privacy audit — the DPO needs names and lifetimes to match against their
   * own scan, and a count cannot be reconciled with anything. Capped, because
   * a site that issues two hundred cookies should not produce a forty-page
   * dossier, and the cap is stated rather than silent.
   */
  w.ruleHeading(t("dossier.cookies"));
  mark(t("dossier.cookies"));
  const thirdPartyCookies = result.cookies.filter(
    (cookie) => !cookie.firstParty,
  ).length;
  if (result.cookies.length) {
    w.body(
      t("dossier.cookiesLead")
        .replace("{n}", String(result.cookies.length))
        .replace("{third}", String(thirdPartyCookies)),
      9.5,
      [70, 70, 74],
    );
    const shownCookies = result.cookies.slice(0, 40);
    w.table(
      [
        { label: t("dossier.colName"), width: 148 },
        { label: t("dossier.colParty"), width: 72 },
        { label: t("dossier.colPurpose"), width: 108 },
        { label: t("dossier.colLifetime"), width: 62 },
        { label: t("dossier.colFlags"), width: 101 },
      ],
      shownCookies.map((cookie) => [
        cookie.name,
        cookie.firstParty ? t("dossier.firstParty") : t("dossier.thirdParty"),
        cookie.purposeHint.replace(/-/g, " "),
        cookie.session
          ? t("dossier.session")
          : cookie.maxAgeSeconds
            ? t("dossier.days").replace(
                "{n}",
                String(Math.round(cookie.maxAgeSeconds / 86_400)),
              )
            : t("pdf.unknown"),
        [
          cookie.secure ? "Secure" : null,
          cookie.httpOnly ? "HttpOnly" : null,
          cookie.sameSite ? `SameSite=${cookie.sameSite}` : null,
        ]
          .filter(Boolean)
          .join(", ") || "-",
      ]),
    );
    if (result.cookies.length > shownCookies.length) {
      w.body(
        t("dossier.truncated")
          .replace("{n}", String(shownCookies.length))
          .replace("{m}", String(result.cookies.length)),
        8.5,
        [120, 120, 126],
      );
    }
  } else {
    // The lead sentence reports a count, and "0 cookies were observed, 0 of them
    // third party" is a worse way of saying what this one line says.
    w.body(t("dossier.noCookies"), 9.5, [70, 70, 74]);
  }

  /*
   * Deep inspection: the notice's promises beside the measurement, the forms
   * and their destinations, and the transport posture.
   *
   * This is the chapter a DPO reads with a marker in hand, so the quote is
   * printed verbatim and the measured column carries numbers. A claim the
   * audit could not decide is printed as undecided rather than dropped: the
   * absence of a contradiction is not a confirmation.
   */
  const inspection = result.deepInspection;
  if (inspection) {
    w.ruleHeading(t("section.inspection"));
    mark(t("section.inspection"));
    w.body(t("inspection.explainer"), 9.5, [70, 70, 74]);

    if (inspection.claims.length) {
      w.label(t("inspection.claims"));
      w.table(
        [
          { label: t("inspection.claim"), width: 236 },
          { label: t("inspection.measured"), width: 200 },
          { label: t("inspection.status"), width: 74 },
        ],
        inspection.claims.map((claim) => [
          `\u201c${claim.claim}\u201d`,
          claim.measured,
          t(`inspection.${claim.status}`),
        ]),
        8,
      );
    } else {
      w.body(t("inspection.noClaims"), 9.5, [70, 70, 74]);
    }

    w.label(t("inspection.transport"));
    w.kv([
      [
        t("inspection.cspGrade"),
        inspection.csp.present
          ? `${inspection.csp.grade} (${inspection.csp.score}/100, ${inspection.csp.defects.length} ${t("inspection.defects")})`
          : t("inspection.cspNone"),
      ],
      [
        t("inspection.integrity"),
        `${inspection.integrity.scriptsWithSri}/${inspection.integrity.externalScripts} scripts · ${inspection.integrity.stylesWithSri}/${inspection.integrity.externalStyles} stylesheets`,
      ],
      [
        t("inspection.unprotectedHosts"),
        inspection.integrity.unprotectedHosts.join(", ") ||
          t("inspection.none"),
      ],
      [
        t("inspection.mixedContent"),
        inspection.mixedContent.join(", ") || t("inspection.none"),
      ],
      [
        t("inspection.certificate"),
        inspection.certificate
          ? `${inspection.certificate.issuer ?? "-"} / ${inspection.certificate.subject ?? "-"}`
          : (inspection.certificateError ?? t("inspection.certMissing")),
      ],
      [
        t("inspection.certValidTo"),
        inspection.certificate
          ? `${inspection.certificate.validTo ?? "-"} (${inspection.certificate.daysRemaining ?? "-"} ${t("inspection.daysShort")})`
          : "-",
      ],
      [t("inspection.certProtocol"), inspection.certificate?.protocol ?? "-"],
    ]);
    for (const defect of inspection.csp.defects.slice(0, 8)) {
      w.bullet(`${defect.directive}: ${defect.issue}`, 9);
    }

    w.label(t("inspection.forms"));
    if (inspection.forms.length) {
      const shownForms = inspection.forms.slice(0, 12);
      w.table(
        [
          { label: t("inspection.form"), width: 150 },
          { label: t("inspection.action"), width: 150 },
          { label: t("inspection.fields"), width: 36, align: "right" },
          { label: t("inspection.sensitive"), width: 86 },
          { label: t("inspection.notes"), width: 88 },
        ],
        shownForms.map((form) => [
          pathOf(form.pageUrl),
          `${form.method} ${form.actionOrigin ?? form.action ?? "-"}`,
          String(form.fields.length),
          form.sensitive.join(", ") || t("inspection.none"),
          form.notes.join(" ") ||
            (form.consentControl ? t("inspection.consentControl") : "-"),
        ]),
        8,
      );
      if (inspection.forms.length > shownForms.length) {
        w.body(
          t("dossier.truncated")
            .replace("{n}", String(shownForms.length))
            .replace("{m}", String(inspection.forms.length)),
          8.5,
          [120, 120, 126],
        );
      }
    } else {
      w.body(t("inspection.noForms"), 9.5, [70, 70, 74]);
    }

    /*
     * The notice's cookie inventory beside the Set-Cookie headers.
     *
     * Only names, lifetimes and purposes are compared: a first-party response
     * cannot say which vendor's script wrote a cookie, so the provider column
     * of the notice is printed and not checked. Rows are capped like every
     * other list; the count above them is not.
     */
    w.label(t("inspection.cookieTable"));
    if (!inspection.cookieTable) {
      w.body(t("inspection.cookieTableUnmeasured"), 9.5, [70, 70, 74]);
    } else if (inspection.cookieTable.declaredCount === 0) {
      w.body(t("inspection.cookieTableMissing"), 9.5, [70, 70, 74]);
    } else {
      w.body(
        `${inspection.cookieTable.declaredCount} ${t("inspection.cookieDeclared")} · ${inspection.cookieTable.observedCount} ${t("inspection.cookieObserved")} · ${inspection.cookieTable.undeclared} ${t("inspection.cookieUndeclared")} · ${inspection.cookieTable.durationMismatches} ${t("inspection.cookieDuration")} · ${inspection.cookieTable.purposeMismatches} ${t("inspection.cookiePurpose")} · ${inspection.cookieTable.unverified} ${t("inspection.cookieUnverified")}`,
        9,
        [70, 70, 74],
      );
      if (inspection.cookieTable.issues.length) {
        w.table(
          [
            { label: t("inspection.cookie"), width: 110 },
            { label: t("inspection.cookieDeclared"), width: 100 },
            { label: t("inspection.cookieObserved"), width: 90 },
            { label: t("inspection.cookieFinding"), width: 210 },
          ],
          inspection.cookieTable.issues.slice(0, 15).map((issue) => {
            const kind = `inspection.cookie${issue.kind.charAt(0).toUpperCase()}${issue.kind.slice(1)}`;
            return [
              issue.name,
              issue.declared,
              issue.observed,
              `${t(kind)}: ${issue.detail}`,
            ];
          }),
          8,
        );
      } else {
        w.body(t("inspection.cookieClean"), 9.5, [70, 70, 74]);
      }

      /*
       * The notice's categories beside the banner's keys.
       *
       * The cookie table above answers "is this cookie described"; this answers
       * "can this purpose be refused at all", which is a different document: a
       * notice can list analytics and advertising cookies exhaustively while
       * its banner offers one accept button. Keys and both sides of every
       * disagreement are printed, so a reader can check the reading rather than
       * take the count on trust.
       */
      const categories = inspection.cookieTable.categories;
      w.label(t("inspection.categoryParity"));
      if (!categories) {
        w.body(t("inspection.categoryUnmeasured"), 9.5, [70, 70, 74]);
      } else if (
        categories.compared === false &&
        categories.issues.length === 0
      ) {
        /* A side was missing, so there is no verdict to print: the counts would
           read as "0 banner keys" and the empty issue list as "nothing wrong",
           which is a clean bill of health for a comparison that never ran.
           Findings, where an older record carries them, still print below. */
        w.body(
          categories.notes[0] ?? t("inspection.categoryUnmeasured"),
          9.5,
          [70, 70, 74],
        );
        if (categories.notes.length > 1) {
          w.body(categories.notes.slice(1).join(" "), 8.5, [110, 110, 114]);
        }
      } else {
        w.body(
          `${categories.declared.length} ${t("inspection.categoryDeclared")} · ${categories.offered.length} ${t("inspection.categoryOffered")} · ${categories.notOffered} ${t("inspection.categoryNotOffered")} · ${categories.observedWithoutKey} ${t("inspection.categoryObserved")} · ${categories.unusedKeys} ${t("inspection.categoryUnusedKey")}`,
          9,
          [70, 70, 74],
        );
        if (categories.source) {
          w.body(
            `${t(
              categories.source === "rendered"
                ? "inspection.categorySourceRendered"
                : "inspection.categorySourceMarkup",
            )}${categories.labels.length > 0 ? ` (${categories.labels.slice(0, 10).join(", ")})` : ""}`,
            8.5,
            [110, 110, 114],
          );
        }
        if (categories.issues.length) {
          w.table(
            [
              { label: t("inspection.category"), width: 88 },
              { label: t("inspection.categorySides"), width: 116 },
              { label: t("inspection.cookieFinding"), width: 296 },
            ],
            categories.issues.map((issue) => [
              `${issue.category} — ${t(
                issue.kind === "not-offered"
                  ? "inspection.categoryNotOffered"
                  : issue.kind === "unused-key"
                    ? "inspection.categoryUnusedKey"
                    : "inspection.categoryObserved",
              )}`,
              `${issue.declared} · ${issue.offered}`,
              issue.detail,
            ]),
            7.5,
          );
        } else {
          w.body(t("inspection.categoryClean"), 9.5, [70, 70, 74]);
        }
        if (categories.notes.length > 0) {
          w.body(categories.notes[0] as string, 8.5, [110, 110, 114]);
        }
      }
    }
  } else {
    w.ruleHeading(t("section.inspection"));
    mark(t("section.inspection"));
    w.body(t("inspection.notMeasured"), 9.5, [70, 70, 74]);
  }

  /*
   * Dark patterns, drawn as nine meters.
   *
   * A single composite score hides the thing an operator needs: which of the
   * nine patterns they actually use. Nine bars against the same axis answer
   * that at a glance, and the count beside each bar keeps the picture from
   * being the only carrier of the number.
   */
  w.ruleHeading(t("dossier.darkPatterns"));
  mark(t("dossier.darkPatterns"));
  w.body(
    t("dossier.darkPatternsLead").replace(
      "{score}",
      String(result.darkPatterns.score),
    ),
    9.5,
    [70, 70, 74],
  );
  const patternKeys = [
    "confirmshaming",
    "forcedAction",
    "visualInterference",
    "disguisedAds",
    "preselection",
    "roachMotel",
    "urgentLanguage",
    "misleadingHierarchy",
    "hiddenInformation",
  ] as const;
  const patternPeak = Math.max(
    1,
    ...patternKeys.map((key) => result.darkPatterns[key].length),
  );
  for (const key of patternKeys) {
    const hits = result.darkPatterns[key];
    const example = hits[0]?.replace(/\s+/g, " ").trim();
    w.pageBreakIfNeeded(18 + (example ? 10 : 0));
    doc.setFont("Lato", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK_2);
    doc.text(t(`dossier.pattern.${key}`), MARGIN, w.y + 5);
    doc.setFont("Lato", "bold");
    doc.setTextColor(...INK);
    doc.text(String(hits.length), MARGIN + 116, w.y + 5, { align: "right" });
    w.meter(
      MARGIN + 126,
      w.y,
      PAGE.width - MARGIN * 2 - 126,
      hits.length / patternPeak,
      hits.length ? SEVERITY_FILL.high : SEVERITY_FILL.info,
      6,
    );
    w.y += 12;
    if (example) {
      doc.setFont("Lato", "normal");
      doc.setFontSize(7.6);
      doc.setTextColor(...FAINT);
      for (const line of doc.splitTextToSize(
        clip(example, 160),
        PAGE.width - MARGIN * 2 - 126,
      ) as string[]) {
        doc.text(line, MARGIN + 126, w.y);
        w.y += 9;
      }
      w.y += 2;
    }
  }
  w.y += 2;

  /*
   * Imprint checklist.
   *
   * § 5 DDG is a list of named facts, so the honest rendering is a list: each
   * one present or absent. A score in its place would say "62% compliant"
   * about a requirement that is binary per item.
   */
  w.ruleHeading(t("dossier.impressum"));
  mark(t("dossier.impressum"));
  w.body(t("dossier.impressumLead"), 9.5, [70, 70, 74]);
  w.kv([
    [
      t("dossier.impressumUrl"),
      result.impressum.url ??
        (result.impressum.detected ? t("pdf.detected") : t("pdf.notFound")),
    ],
  ]);
  const imprintChecks: [string, boolean][] = [
    [t("dossier.impressum.company"), result.impressum.hasCompanyName],
    [t("dossier.impressum.address"), result.impressum.hasPostalAddress],
    [t("dossier.impressum.phone"), result.impressum.hasPhone],
    [t("dossier.impressum.email"), result.impressum.hasEmail],
    [t("dossier.impressum.register"), result.impressum.hasRegisterEntry],
    [t("dossier.impressum.vat"), result.impressum.hasVatId],
    [t("dossier.impressum.representation"), result.impressum.hasRepresentation],
  ];
  const checkColumn = (PAGE.width - MARGIN * 2) / 2;
  let checkIndex = 0;
  let checkY = w.y;
  for (const [label, present] of imprintChecks) {
    const column = checkIndex % 2;
    if (column === 0) checkY = w.y;
    const x = MARGIN + column * checkColumn;
    w.swatch(x, checkY - 5, present ? VERDICT_FILL.pass : VERDICT_FILL.fail, 5);
    doc.setFont("Lato", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...(present ? INK_2 : INK));
    doc.text(label, x + 10, checkY);
    doc.setFont("Lato", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...(present ? VERDICT_FILL.pass : VERDICT_FILL.fail));
    doc.text(
      present ? t("common.yes") : t("common.no"),
      x + checkColumn - 16,
      checkY,
      { align: "right" },
    );
    if (column === 1) w.y += 14;
    checkIndex += 1;
  }
  if (imprintChecks.length % 2) w.y += 14;
  w.y += 4;

  /*
   * Where the time went.
   *
   * Phase durations are measured, not estimated, and they answer a question a
   * customer asks without phrasing it: was this report quick because the site
   * is small or because the audit was shallow?
   */
  const timedPhases = result.phases
    .filter((phase) => phase.startedAt && phase.finishedAt)
    .map((phase) => ({
      label: t(`phase.${phase.id}`),
      ms: Math.max(
        0,
        new Date(phase.finishedAt as string).getTime() -
          new Date(phase.startedAt as string).getTime(),
      ),
    }));
  if (timedPhases.length) {
    w.ruleHeading(t("section.timing"));
    mark(t("section.timing"));
    w.body(t("dossier.timingLead"), 9.5, [70, 70, 74]);
    const peak = Math.max(1, ...timedPhases.map((phase) => phase.ms));
    for (const phase of timedPhases) {
      w.pageBreakIfNeeded(16);
      doc.setFont("Lato", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK_2);
      doc.text(clip(phase.label, 42), MARGIN, w.y + 5);
      w.meter(
        MARGIN + 130,
        w.y,
        PAGE.width - MARGIN * 2 - 130 - 48,
        phase.ms / peak,
        [64, 99, 222],
        6,
      );
      doc.setFont("Lato", "bold");
      doc.setTextColor(...INK);
      doc.text(
        phase.ms >= 1000
          ? `${(phase.ms / 1000).toFixed(1)} s`
          : `${Math.round(phase.ms)} ms`,
        PAGE.width - MARGIN,
        w.y + 5,
        { align: "right" },
      );
      w.y += 14;
    }
    w.y += 4;
  }

  /*
   * Credentials in the public source.
   *
   * Printed before the "not measured" list because it is a measurement. Each
   * row carries the masked value and the page it came from — never the key: a
   * report is forwarded, and a dossier that leaked what it found would be worse
   * than not having looked.
   */
  if (result.secrets) {
    const scan = result.secrets;
    w.ruleHeading(t("dossier.secrets"));
    mark(t("dossier.secrets"));
    w.body(
      t("dossier.secretsLead")
        .replace("{pages}", String(scan.scannedPages))
        .replace("{bytes}", String(scan.scannedBytes)),
      9.5,
      [70, 70, 74],
    );
    if (scan.hits.length === 0) {
      w.body(t("dossier.secretsNone"), 9.5, [70, 70, 74]);
    } else {
      for (const hit of scan.hits) {
        w.pageBreakIfNeeded(24);
        doc.setFont("Lato", "bold");
        doc.setFontSize(9);
        doc.setTextColor(...INK);
        doc.text(clip(`${hit.kind}  ${hit.masked}`, 60), MARGIN, w.y + 5);
        doc.setFont("Lato", "normal");
        doc.setFontSize(7.6);
        doc.setTextColor(...FAINT);
        doc.text(clip(hit.page, 70), PAGE.width - MARGIN, w.y + 5, {
          align: "right",
        });
        w.y += 11;
        for (const line of doc.splitTextToSize(
          clip(hit.context, 150),
          PAGE.width - MARGIN * 2 - 6,
        ) as string[]) {
          doc.text(line, MARGIN + 6, w.y);
          w.y += 8.5;
        }
        w.y += 3;
      }
    }
    w.body(t("dossier.secretsScope"), 8.5, [95, 95, 100]);
    w.y += 4;
  }

  /*
   * What this audit did not measure.
   *
   * Every line is derived from what the run actually did: pages that came back
   * without JavaScript, controls the engine could not decide, the things no
   * crawler does. Kept separate from the limitations list, which is about the
   * method in general; this is about this report in particular.
   */
  w.ruleHeading(t("dossier.notMeasured"));
  mark(t("dossier.notMeasured"));
  w.body(t("dossier.notMeasuredLead"), 9.5, [70, 70, 74]);
  const manualOnly = allFindings.filter((finding) => finding.manualOnly).length;
  if (manualOnly)
    w.bullet(t("dossier.manualOnly").replace("{n}", String(manualOnly)), 9.5);
  const staticPages = readPages.filter(
    (page) => page.transport === "http",
  ).length;
  if (staticPages)
    w.bullet(t("dossier.staticRead").replace("{n}", String(staticPages)), 9.5);
  w.bullet(t("dossier.formsNotSubmitted"), 9.5);
  w.bullet(t("dossier.authenticated"), 9.5);

  w.ruleHeading(t("section.limitations"));
  mark(t("section.limitations"));
  for (const limitation of result.limitations) w.bullet(limitation, 9.5);

  w.ruleHeading(t("section.evidence"));
  mark(t("section.evidence"));
  w.kv([
    [t("evidence.chainEntries"), `${result.ledger.length}`],
    [t("evidence.root"), result.seal.root],
    [
      t("pdf.signature"),
      `${result.seal.signatureAlgorithm} (${t("evidence.key")}: ${result.seal.keyId})`,
    ],
    [
      t("evidence.sealedAt"),
      new Date(result.seal.sealedAt).toLocaleString(language),
    ],
  ]);
  w.body(result.seal.verificationInstructions, 9);

  /*
   * What was refused for this dossier.
   *
   * Printed on paper because that is where this fact is worth the most: a
   * reader holding the dossier a week later is the one who needs to know that
   * somebody tried to slide a doctored screenshot into it, and the reply to the
   * request that was refused is long gone. It is said in the same breath as the
   * seal, and says plainly that it sits outside it — a note appended to a sealed
   * record would change the hash the seal covers, so what the seal vouches for
   * and what happened to the dossier are two different statements, and this
   * block is the second one.
   */
  if (refusals.length > 0) {
    w.ruleHeading(t("section.recordIntegrity"));
    mark(t("section.recordIntegrity"));
    w.bullet(
      t(
        refusals.length === 1 ? "recordIntegrity.one" : "recordIntegrity.many",
      ).replace("{n}", String(refusals.length)),
      9.5,
    );
    for (const refusal of refusals) {
      w.bullet(
        `${new Date(refusal.at).toLocaleString(language)} · ${refusal.file} — ${refusal.reason}`,
        9,
      );
    }
    w.body(t("recordIntegrity.outsideSeal"), 9, [70, 70, 74]);
  }

  /*
   * This site's earlier dossiers that no longer exist.
   *
   * A reader holding paper cannot open the store, and the store is where a
   * deleted report would otherwise be remembered. Printing the gap here is what
   * turns "I never received that audit" and "it was deleted on the 12th" into
   * two different answers on one page. Scoped to this target by the engine, so
   * the block never names another customer's site.
   *
   * It sits beside the seal and says so: the trail is kept next to the record,
   * and an entry appended to the sealed file would change the hash the seal
   * covers.
   */
  if (priorDeletions.length > 0) {
    w.ruleHeading(t("section.deletionHistory"));
    mark(t("section.deletionHistory"));
    w.bullet(
      t(
        priorDeletions.length === 1
          ? "deletionHistory.one"
          : "deletionHistory.many",
      ).replace("{n}", String(priorDeletions.length)),
      9.5,
    );
    for (const entry of priorDeletions) {
      w.bullet(
        `${t("deleted.taken")}: ${new Date(entry.finishedAt).toLocaleString(language)} · ` +
          `${t("deleted.score")}: ${entry.score} · ` +
          `${t("deleted.when")}: ${new Date(entry.deletedAt).toLocaleString(language)}`,
        9,
      );
    }
    w.body(t("deletionHistory.outsideSeal"), 9, [70, 70, 74]);
  }

  /*
   * Verify by scanning.
   *
   * The dossier is often printed, forwarded or filed, and in all three the
   * reader is holding a copy they did not download from the operator. The code
   * and the address both open the verification *page* with this audit id
   * already in place — not the JSON endpoint, which is what a phone used to
   * show after a scan, and not a bare id, which the reader would have to retype
   * from a printed line. Printed as text as well, because a scanner is not
   * always at hand, and the id is printed on its own line for the same reason.
   */
  const verifyUrl = verifyPageUrl(
    result.id,
    verifyPageBase(
      typeof location === "undefined" ? undefined : location.origin,
    ),
  );
  /*
   * What a person proved, printed beside what the machine measured.
   *
   * The annex travels with the dossier rather than inside the record, so the
   * paper has to carry it too. A client reading a printed report could see the
   * sealed score and nothing of the controls no crawl can decide, and their
   * own team's work on those controls would be missing from the document they
   * file. Two numbers are printed for the reason the screen shows two: the
   * machine's score is what the seal covers, and the attested score is that
   * plus what somebody tested. The two are never averaged, because a human
   * assertion inside a signed number is worse than no number at all.
   *
   * An annex with no entries prints nothing. A heading over no rows would read
   * as "we looked and found nothing", which on this page would be a claim
   * about the client's own paperwork rather than about the audit.
   */
  if (annex && annex.entries.length > 0) {
    const byControl = new Map<string, { framework: string; title: string }>();
    let manualTotal = 0;
    for (const framework of result.frameworks) {
      for (const finding of framework.findings) {
        byControl.set(finding.id, {
          framework: FRAMEWORK_SHORT[framework.id] || framework.id,
          title: finding.title,
        });
        if (
          framework.binding &&
          (finding.manualOnly || finding.verdict === "unknown")
        ) {
          manualTotal += 1;
        }
      }
    }

    w.ruleHeading(t("section.attestation"));
    mark(t("section.attestation"));
    w.body(t("attestation.pdfLead"), 9.5, [70, 70, 74]);

    // The pair: measured, attested. Labels above the number, notes below the
    // rule, so the two figures cannot be read as one figure split in two.
    w.pageBreakIfNeeded(78);
    const pairTop = w.y + 4;
    const column = (PAGE.width - MARGIN * 2) / 2;
    const pairs = [
      {
        label: t("attestation.measured"),
        value: result.scorecard.overall,
        note: t("attestation.measuredNote"),
      },
      {
        label: t("attestation.withAttestations"),
        value: annex.score.overall,
        note: t("attestation.pdfAttestedNote").replace(
          "{n}",
          String(annex.score.attested),
        ),
      },
    ];
    pairs.forEach((cell, index) => {
      const x = MARGIN + index * column;
      doc.setFont("Lato", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(...LABEL);
      doc.text(cell.label.toLocaleUpperCase(language), x, pairTop);
      doc.setFont("Lato", "bold");
      doc.setFontSize(24);
      doc.setTextColor(...INK);
      doc.text(String(cell.value), x, pairTop + 22);
      doc.setFont("Lato", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...FAINT);
      (doc.splitTextToSize(cell.note, column - 16) as string[])
        .slice(0, 3)
        .forEach((line, noteIndex) => {
          doc.text(line, x, pairTop + 36 + noteIndex * 9);
        });
    });
    w.y = pairTop + 68;

    /* The seal facts, as one row or two. An annex carries a seal once it has
       entries, but the view allows a null one, and "intact" printed over "no
       annex seal" would be the page arguing with itself. */
    const seal = annex.seal;
    const counts = t("attestation.counts")
      .replace("{n}", String(annex.entries.length))
      .replace("{total}", String(Math.max(manualTotal, annex.entries.length)));
    w.kv(
      seal
        ? [
            [
              seal.intact === false
                ? t("attestation.broken")
                : t("attestation.intact"),
              counts,
            ],
            [
              t("attestation.pdfSeal"),
              seal.root.slice(0, 16) +
                "… · " +
                new Date(seal.sealedAt).toLocaleDateString(language),
            ],
          ]
        : [[t("attestation.pdfUnsigned"), counts]],
    );

    /* An address, next to the root: the reader with paper in hand can tap it
       or type it, and the page compares its own annex against the root printed
       above. The same endpoint answers for the record, so the dossier does not
       invent a second route to maintain. */
    doc.setFont("Lato", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...LABEL);
    for (const line of doc.splitTextToSize(
      t("attestation.pdfCheck"),
      PAGE.width - MARGIN * 2,
    ) as string[]) {
      w.pageBreakIfNeeded(12);
      doc.text(line, MARGIN, w.y);
      w.y += 11;
    }
    doc.setFont("Lato", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...INK_2);
    for (const line of doc.splitTextToSize(
      verifyUrl,
      PAGE.width - MARGIN * 2,
    ) as string[]) {
      w.pageBreakIfNeeded(12);
      doc.textWithLink(line, MARGIN, w.y, { url: verifyUrl });
      w.y += 11;
    }
    w.y += 4;

    // One row per attested control: what was decided, how it was tested, on
    // what, and by whom. The four parts are the same four the console demands
    // before it will seal an entry, so a printed row can always be repeated.
    const detail = (text: string, colour: RGB = [70, 70, 74]) => {
      doc.setFont("Lato", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...colour);
      for (const line of doc.splitTextToSize(
        text,
        PAGE.width - MARGIN * 2 - 14,
      ) as string[]) {
        w.pageBreakIfNeeded(13);
        doc.text(line, MARGIN + 14, w.y);
        w.y += 11;
      }
    };

    for (const entry of annex.entries) {
      const control = byControl.get(entry.controlId);
      w.pageBreakIfNeeded(58);
      const baseline = w.y;
      w.swatch(MARGIN, baseline - 5.5, VERDICT_FILL[entry.result]);
      const title = [
        control?.framework,
        entry.controlId,
        control?.title ? "- " + control.title : null,
      ]
        .filter(Boolean)
        .join(" ");
      doc.setFont("Lato", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...INK);
      for (const line of doc.splitTextToSize(
        title,
        PAGE.width - MARGIN * 2 - 74,
      ) as string[]) {
        doc.text(line, MARGIN + 12, w.y);
        w.y += 12;
      }
      doc.setFont("Lato", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...INK_2);
      doc.text(vLabel(entry.result), PAGE.width - MARGIN, baseline, {
        align: "right",
      });
      detail(t("attestation.method") + ": " + entry.method);
      detail(t("attestation.sample") + ": " + entry.sample, [48, 48, 52]);
      detail(
        t("attestation.who") +
          ": " +
          entry.attestedBy +
          " · " +
          new Date(entry.attestedAt).toLocaleDateString(language),
      );
      if (entry.note) {
        detail(t("attestation.noteField") + ": " + entry.note, [90, 90, 95]);
      }
      if (entry.evidence.length > 0) {
        detail(
          t("attestation.pdfEvidence").replace(
            "{n}",
            String(entry.evidence.length),
          ),
          [120, 120, 126],
        );
        /* One line per file, because "two files are held" cannot be checked by
           anybody and "consent-reject.har, 24310 bytes, b2f3…" can: the reader
           holding the file hashes it and sees whether it is the one filed. The
           digest is shortened because a paper page carries 64 hex characters
           badly, and the first twelve are enough to tell two files apart. */
        for (const item of entry.evidence) {
          detail(
            "· " +
              item.name +
              " · " +
              item.sha256.slice(0, 12) +
              "… · " +
              item.bytes.toLocaleString(language) +
              " bytes",
            [140, 140, 146],
          );
        }
      }
      w.y += 7;
    }
  }

  /* The annex could not be read, so the page says that instead of saying
     nothing. Silence here would be a claim about the client's own paperwork —
     "nobody tested anything by hand" — made by a console that only knows the
     question went unanswered. */
  if (!annex && annexUnreadable) {
    w.ruleHeading(t("section.attestation"));
    mark(t("section.attestation"));
    w.body(t("attestation.pdfUnreadable"), 9.5, [70, 70, 74]);
  }

  w.ruleHeading(t("dossier.verify"));
  mark(t("dossier.verify"));
  w.body(t("dossier.verifyLead"), 9.5, [70, 70, 74]);
  w.pageBreakIfNeeded(96);
  const qrSize = 74;
  const verifyTop = w.y;
  const qrDrawn = /^https?:/i.test(verifyUrl)
    ? w.qr(MARGIN, verifyTop + 4, qrSize, verifyUrl)
    : 0;
  if (qrDrawn) {
    doc.setFont("Lato", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...LABEL);
    doc.text(
      t("dossier.qrCaption").toLocaleUpperCase(language),
      MARGIN,
      verifyTop + qrSize + 16,
    );
  }
  const verifyX = MARGIN + (qrDrawn ? qrSize + 20 : 0);
  doc.setFont("Lato", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...LABEL);
  doc.text(
    t("dossier.verifyLink").toLocaleUpperCase(language),
    verifyX,
    verifyTop + 12,
  );
  doc.setFont("Lato", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  const verifyLines = doc.splitTextToSize(
    verifyUrl,
    PAGE.width - MARGIN - verifyX,
  ) as string[];
  verifyLines.forEach((line, index) => {
    doc.text(line, verifyX, verifyTop + 26 + index * 11);
  });
  /* The id on its own line: a reader with a flat phone, a long URL broken
     across two lines, or a copy of the page can still type it into the form
     the address opens. */
  const idLabelY = verifyTop + 26 + verifyLines.length * 11 + 4;
  doc.setFont("Lato", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...LABEL);
  doc.text(
    t("dossier.verifyId").toLocaleUpperCase(language),
    verifyX,
    idLabelY,
  );
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...INK);
  doc.text(clip(result.id, 60), verifyX, idLabelY + 10);
  w.y = verifyTop + Math.max(qrSize + 22, idLabelY - verifyTop + 16) + 6;

  /*
   * Method and reproducibility.
   *
   * The numbers above are only worth what a reader can check about how they
   * were produced. Placed after the evidence so the dossier ends on the part
   * that makes its own claims falsifiable.
   */
  const transportsUsed = [...new Set(readPages.map((page) => page.transport))];
  w.ruleHeading(t("dossier.method"));
  mark(t("dossier.method"));
  w.body(t("dossier.methodLead"), 9.5, [70, 70, 74]);
  w.kv([
    [t("dossier.methodVersion"), `${result.version} (${result.id})`],
    [t("dossier.methodEngine"), t("pdf.engineValue")],
    // Which table decided these verdicts. A reader comparing two dossiers has
    // to be able to see whether the engine moved between them, or a rule
    // change reads as the site's improvement in the client's own file.
    [
      t("dossier.methodRules"),
      result.engine?.rules
        ? `${result.engine.rules.version} · ${result.engine.rules.controls}`
        : t("pdf.unknown"),
    ],
    [
      t("dossier.methodPages"),
      `${readPages.length} / ${result.crawl.requested}`,
    ],
    [
      t("dossier.methodDepth"),
      String(
        readPages.reduce((deepest, page) => Math.max(deepest, page.depth), 0),
      ),
    ],
    [
      t("dossier.methodTransport"),
      transportsUsed
        .map((transport) =>
          transport === "browser"
            ? t("pdf.transportBrowser")
            : t("pdf.transportHttp"),
        )
        .join(", ") || t("pdf.unknown"),
    ],
    [t("dossier.methodLedger"), String(result.ledger.length)],
    [t("dossier.methodRoot"), result.seal.root],
    [
      t("pdf.conducted"),
      `${new Date(result.startedAt).toLocaleString(language)} - ${new Date(result.finishedAt).toLocaleString(language)}`,
    ],
  ]);

  /*
   * Annex: the engine's untrimmed reasoning.
   *
   * The section above prints one line per instrument because the engine's own
   * prose repeats the same sentence for most of them. The screen keeps that
   * prose behind a disclosure; the dossier keeps it here, after the method,
   * where a reader arguing with a conclusion can find every sentence the
   * engine wrote about every instrument - verbatim, and not in place of the
   * answer.
   */
  const annexRows = reasoningAnnex(result.territoriality.excluded);
  if (annexRows.length) {
    w.ruleHeading(t("pdf.reasoningAnnex"));
    mark(t("pdf.reasoningAnnex"));
    w.body(
      t("pdf.reasoningAnnexNote").replace("{n}", String(annexRows.length)),
      9,
      [70, 70, 74],
    );
    for (const row of annexRows) {
      w.pageBreakIfNeeded(26);
      doc.setFont("Lato", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      doc.text(row.name, MARGIN, w.y);
      w.y += 11;
      w.body(row.text, 8.5, [90, 90, 96]);
    }
  }
  /*
   * The two reserved pages, painted now that the body knows where it landed.
   *
   * `doc.setPage` moves the writing cursor without disturbing the pages in
   * between, so this is the same document, not a rebuilt one — the numbers
   * here are the numbers the reader will actually turn to.
   */
  doc.setPage(summaryPage);
  const summaryWidth = PAGE.width - MARGIN * 2;
  let sy = MARGIN + 12;
  const summaryLine = (
    text: string,
    size = 10,
    colour: RGB = [48, 48, 52],
    from = MARGIN,
  ) => {
    doc.setFont("Lato", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...colour);
    for (const line of doc.splitTextToSize(
      text,
      summaryWidth - (from - MARGIN),
    ) as string[]) {
      doc.text(line, from, sy);
      sy += size + 3.6;
    }
    sy += 3;
  };
  /**
   * As much of `text` as fits on one line, with an ellipsis when it was cut.
   *
   * Clipping by character count was the first attempt, and it is wrong by
   * construction: forty wide capitals and forty narrow ones are not the same
   * width, so the longest titles ran into the column beside them.
   */
  const fit = (text: string, width: number) => {
    const lines = doc.splitTextToSize(text, width - 6) as string[];
    if (lines.length <= 1) return text;
    return `${(lines[0] ?? "").trimEnd()}…`;
  };
  const summaryLabel = (text: string) => {
    doc.setFont("Lato", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...LABEL);
    doc.text(text.toLocaleUpperCase(language), MARGIN, sy);
    sy += 13;
  };

  doc.setFont("Lato", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...INK);
  doc.text(t("dossier.summary"), MARGIN, sy);
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...LABEL);
  doc.text(result.canonicalUrl, PAGE.width - MARGIN, sy, { align: "right" });
  sy += 12;
  doc.setDrawColor(222, 222, 226);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, sy, PAGE.width - MARGIN, sy);
  sy += 24;

  // The verdict, the score and the three numbers that decide whether the
  // reader keeps reading — in one band across the top.
  const summaryVerdict = tone(result.scorecard.verdict);
  doc.setFont("Lato", "bold");
  doc.setFontSize(32);
  doc.setTextColor(...INK);
  doc.text(String(result.scorecard.overall), MARGIN, sy + 10);
  const scoreWidth = doc.getTextWidth(String(result.scorecard.overall));
  doc.setFont("Lato", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...FAINT);
  doc.text("/ 100", MARGIN + scoreWidth + 6, sy + 10);
  const summaryChip = vLabel(result.scorecard.verdict).toLocaleUpperCase(
    language,
  );
  doc.setFont("Lato", "bold");
  doc.setFontSize(8);
  const summaryChipWidth = doc.getTextWidth(summaryChip) + 16;
  doc.setFillColor(...tint(result.scorecard.verdict));
  doc.roundedRect(MARGIN + 96, sy - 6, summaryChipWidth, 16, 8, 8, "F");
  doc.setTextColor(...summaryVerdict);
  doc.text(summaryChip, MARGIN + 96 + summaryChipWidth / 2, sy + 5, {
    align: "center",
  });
  const headline = [
    { value: open.length, caption: t("dossier.openControls") },
    { value: blocking.length, caption: t("score.blocking") },
    {
      value: result.territoriality.binding.length,
      caption: t("score.binding"),
    },
  ];
  headline.forEach((item, index) => {
    const x = MARGIN + 240 + index * 86;
    doc.setFont("Lato", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...INK);
    doc.text(String(item.value), x, sy);
    doc.setFont("Lato", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...LABEL);
    (doc.splitTextToSize(item.caption, 78) as string[]).forEach(
      (line, lineIndex) => {
        doc.text(line, x, sy + 12 + lineIndex * 8);
      },
    );
  });
  sy += 56;

  summaryLine(
    t("dossier.summaryLead")
      .replace("{host}", host)
      .replace("{score}", String(result.scorecard.overall))
      .replace("{verdict}", vLabel(result.scorecard.verdict))
      .replace("{open}", String(open.length))
      .replace("{total}", String(allFindings.length))
      .replace("{blocking}", String(blocking.length))
      .replace("{binding}", String(result.territoriality.binding.length)),
  );

  /* Where this number sits among the ones the engine has produced. One line,
     immediately under the score it qualifies: the page's job is to make the
     score mean something, and a score with nothing beside it is a horoscope. */
  if (benchmark && benchmark.count > 1) {
    doc.setFont("Lato", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...FAINT);
    doc.text(
      t("pdf.benchmark")
        .replace("{count}", String(benchmark.count))
        .replace("{median}", String(benchmark.median)),
      MARGIN,
      sy,
    );
    sy += 12;
  }
  sy += 6;

  // What to do first: the remediation text of the worst findings, in the order
  // they were ranked. Four is a briefing; twenty is the report itself.
  if (worst.length) {
    summaryLabel(t("dossier.priorities"));
    for (const { finding } of worst.slice(0, 4)) {
      if (sy > PAGE.height - BOTTOM - 160) break;
      doc.setFont("Lato", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...tone("fail"));
      doc.text(finding.id, MARGIN, sy);
      summaryLine(clip(finding.remediation, 190), 9, [70, 70, 74], MARGIN + 60);
      sy += 2;
    }
    sy += 4;
  }

  // Worst findings first, each linked to the section that discusses it.
  if (worst.length) {
    summaryLabel(t("dossier.topFindings"));
    for (const { finding, framework } of worst) {
      if (sy > PAGE.height - BOTTOM - 120) break;
      doc.setFillColor(...SEVERITY_FILL[finding.severity]);
      doc.circle(MARGIN + 3, sy - 2.5, 2.6, "F");
      doc.setFont("Lato", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      const page = frameworkPages[finding.framework];
      // The right-hand label owns a fixed column; the title gets what is left
      // of the line, measured rather than counted.
      const line = fit(`${finding.id} - ${finding.title}`, summaryWidth - 118);
      if (page) {
        doc.textWithLink(line, MARGIN + 12, sy, {
          pageNumber: page,
        });
      } else {
        doc.text(line, MARGIN + 12, sy);
      }
      doc.setFont("Lato", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...LABEL);
      doc.text(
        `${framework.short}${page ? ` - ${t("dossier.page")} ${page}` : ""}`,
        PAGE.width - MARGIN,
        sy,
        { align: "right" },
      );
      sy += 16;
    }
    sy += 4;
  }

  // Scope in four numbers, so the summary cannot be read as a whole-site audit
  // when it was a six-page one.
  summaryLabel(t("dossier.scope"));
  const scopeItems = [
    { value: String(readPages.length), caption: t("dossier.pagesRead") },
    { value: String(discovered), caption: t("dossier.pagesDiscovered") },
    { value: String(result.trackers.length), caption: t("section.trackers") },
    { value: String(result.cookies.length), caption: t("dossier.cookies") },
  ];
  scopeItems.forEach((item, index) => {
    const width = summaryWidth / 4;
    const x = MARGIN + index * width;
    doc.setFont("Lato", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...INK);
    doc.text(item.value, x, sy);
    doc.setFont("Lato", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...LABEL);
    (doc.splitTextToSize(item.caption, width - 10) as string[]).forEach(
      (caption, captionIndex) => {
        doc.text(caption, x, sy + 11 + captionIndex * 8);
      },
    );
  });

  /*
   * Contents, with dot leaders and one reading key.
   *
   * A paperback table of contents, not a list: the eye follows the leaders to
   * the number. The reading key goes here because the four verdict words are
   * the vocabulary the rest of the document is written in, and a reader who
   * meets them first on page nine has already misread eight pages.
   */
  doc.setPage(contentsPage);
  let cy = MARGIN + 12;
  doc.setFont("Lato", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...INK);
  doc.text(t("dossier.contents"), MARGIN, cy);
  cy += 22;
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...LABEL);
  for (const line of doc.splitTextToSize(
    t("dossier.contentsNote"),
    summaryWidth,
  ) as string[]) {
    doc.text(line, MARGIN, cy);
    cy += 11;
  }
  cy += 12;
  const leaderRight = PAGE.width - MARGIN;
  /*
   * The summary is front matter and is not in `toc` — that list is filled as
   * body sections are laid out — but a reader who has just read the contents
   * page should be told the summary is on the next one. Listing it first is
   * also what makes the printed order match the document's own.
   */
  const contentsEntries = [
    { title: t("dossier.summary"), page: summaryPage },
    ...toc,
  ];
  for (const entry of contentsEntries) {
    const page = String(entry.page);
    const title = clip(entry.title, 62);
    doc.setFont("Lato", "normal");
    doc.setFontSize(10);
    doc.setTextColor(48, 48, 52);
    doc.text(title, MARGIN, cy);
    doc.setFontSize(8);
    const pageTextWidth = doc.getTextWidth(page);
    const from = MARGIN + doc.getTextWidth(title) + 6;
    const to = leaderRight - pageTextWidth - 6;
    doc.setDrawColor(...FAINT);
    doc.setLineWidth(0.5);
    doc.setLineDashPattern([0.6, 2.4], 0);
    if (to > from) doc.line(from, cy - 2.5, to, cy - 2.5);
    doc.setLineDashPattern([], 0);
    doc.setFont("Lato", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(page, leaderRight, cy, { align: "right" });
    cy += 16;
  }
  cy += 14;
  doc.setFont("Lato", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(...LABEL);
  doc.text(t("dossier.readingKey").toLocaleUpperCase(language), MARGIN, cy);
  cy += 14;
  const keyRows: [RGB, string][] = [
    [VERDICT_FILL.pass, t("dossier.keyPass")],
    [VERDICT_FILL.warn, t("dossier.keyWarn")],
    [VERDICT_FILL.fail, t("dossier.keyFail")],
    [VERDICT_FILL.neutral, t("dossier.keyManual")],
  ];
  for (const [colour, label] of keyRows) {
    doc.setFillColor(...colour);
    doc.roundedRect(MARGIN, cy - 5.5, 7, 7, 1.5, 1.5, "F");
    doc.setFont("Lato", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK_2);
    doc.text(label, MARGIN + 14, cy);
    cy += 14;
  }

  // Bookmarks in the same order the pages are bound, so the outline is a second
  // table of contents rather than a different one.
  doc.outline.add(null, t("dossier.contents"), { pageNumber: contentsPage });
  doc.outline.add(null, t("dossier.summary"), { pageNumber: summaryPage });
  for (const entry of toc) {
    doc.outline.add(null, entry.title, { pageNumber: entry.page });
  }

  doc.setProperties({
    title: `${host} - ${customTitle ?? t("pdf.letterhead")}`,
    subject: `${result.id} - ${t("dossier.summary")}: ${result.scorecard.overall}/100 (${vLabel(result.scorecard.verdict)})`,
    author: result.provider?.name?.trim() || "AuditForWhat",
    keywords: [
      result.canonicalUrl,
      ...result.territoriality.binding.map((id) => FRAMEWORK_SHORT[id]),
      result.seal.root,
    ].join(", "),
    creator: `${result.provider?.name?.trim() || "AuditForWhat"} ${result.version}`,
  });

  // Footer on every page
  const pages = doc.getNumberOfPages();
  const footerTemplate = (
    result.provider?.name?.trim()
      ? t("pdf.footer.brand").replace("{brand}", result.provider.name.trim())
      : t("pdf.footer")
  ).replace("{id}", result.id);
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
  /*
   * The language of this edition, stated on its own page.
   *
   * A partly translated legal document that does not say so is worse than an
   * untranslated one: the reader assumes the quotations were translated too.
   * The note is printed only when the edition is not English, and it says which
   * parts are German or Turkish and which are the source language.
   */
  if (language !== "en") {
    doc.addPage();
    w.y = MARGIN;
    doc.setFont("Lato", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...INK);
    doc.text(dossierText(language, "dossier.languageNoteTitle"), MARGIN, w.y);
    w.y += 22;
    doc.setFont("Lato", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK_2);
    const note = doc.splitTextToSize(
      dossierText(language, "dossier.languageNote"),
      PAGE.width - MARGIN * 2,
    ) as string[];
    doc.text(note, MARGIN, w.y);
  }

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
  refusals: RestoreRefusal[] = [],
  baseline: AuditResult | null = null,
  benchmark: { count: number; median: number } | null = null,
  priorDeletions: DeletionEntry[] = [],
  shareToken?: string,
  annex: AttestationAnnexView | null = null,
  annexUnreadable = false,
  branding: PdfBranding | null = null,
): Promise<SaveOutcome> {
  const { blob, filename } = await buildDossier(
    result,
    localeLabel,
    refusals,
    baseline,
    benchmark,
    priorDeletions,
    annex,
    shareToken,
    annexUnreadable,
    branding,
  );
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
  refusals: RestoreRefusal[] = [],
  baseline: AuditResult | null = null,
  benchmark: { count: number; median: number } | null = null,
  priorDeletions: DeletionEntry[] = [],
  /** Built into the mailed file for the same reason it is printed: the
   *  attachment is the dossier, and an annex left out of it is work the
   *  customer paid for how they did it. See exportDossier. */
  annex: AttestationAnnexView | null = null,
  annexUnreadable = false,
  branding: PdfBranding | null = null,
): Promise<{ base64: string; filename: string }> {
  const { blob, filename } = await buildDossier(
    result,
    localeLabel,
    refusals,
    baseline,
    benchmark,
    priorDeletions,
    annex,
    /* The mailed file has no share link to carry, and the flag must not slip
       into that slot: it would print a boolean as if it were a token. */
    undefined,
    annexUnreadable,
    branding,
  );
  const buffer = await blob.arrayBuffer();
  return { base64: toBase64(new Uint8Array(buffer)), filename };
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
export async function saveBlob(
  blob: Blob,
  filename: string,
): Promise<SaveOutcome> {
  // Server transport first, but only when there is a server.
  //
  // Against a static host this would POST to an endpoint that does not exist,
  // receive the host's 404 page, and hand the operator a file with the right
  // name that is not the dossier — the exact failure shape this function has
  // already been burned by. A deployment with no process behind it answers the
  // same way to the picker and the anchor, both of which are local, so the
  // branch costs nothing.
  if (
    !isPublicSurface() &&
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
      const frameName = `auditforwhat-dl-${Math.random().toString(36).slice(2, 10)}`;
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
  return saveBlob(blob, `auditforwhat-audit-${result.id}.json`);
}

/**
 * A one-page executive summary: the score, the verdict, the short narrative,
 * the blocking findings and the scope, on a single A4 sheet. The full dossier
 * stays the record; this is the page a manager forwards.
 */
export async function exportExecutiveSummary(
  result: AuditResult,
  localeLabel = "en",
  branding: PdfBranding | null = null,
): Promise<SaveOutcome> {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.addFileToVFS("Lato-Regular.ttf", LATO_REGULAR);
  doc.addFont("Lato-Regular.ttf", "Lato", "normal");
  doc.addFileToVFS("Lato-Bold.ttf", LATO_BOLD);
  doc.addFont("Lato-Bold.ttf", "Lato", "bold");
  doc.setFont("Lato", "normal");

  const language = normalizeDossierLanguage(localeLabel);
  const t = (key: string) => dossierText(language, key);
  const vLabel = (verdict: AuditResult["scorecard"]["verdict"]): string =>
    dossierText(language, `verdict.${verdict}`);
  const sLabel = (severity: Severity): string =>
    dossierText(language, `severity.${severity}`);

  const host = hostnameOf(result.target);
  const width = PAGE.width - MARGIN * 2;
  let y = MARGIN;

  doc.setFont("Lato", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...LABEL);
  doc.text(
    (branding?.title?.trim() || t("pdf.letterhead")).toUpperCase(),
    MARGIN,
    y,
  );
  const summaryLogo = logoFromDataUrl(branding?.logoDataUrl);
  if (summaryLogo) {
    try {
      doc.addImage(
        summaryLogo.data,
        summaryLogo.format,
        PAGE.width - MARGIN - 44,
        y - 14,
        44,
        44,
      );
    } catch {
      // An unreadable logo must not fail the summary export.
    }
  }
  y += 22;

  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text(host, MARGIN, y);
  y += 18;
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...LABEL);
  doc.text(
    `${result.target} · ${new Date(result.finishedAt).toLocaleDateString(localeLabel)}`,
    MARGIN,
    y,
  );
  y += 24;

  // Score band.
  const verdict = result.scorecard.verdict;
  doc.setFillColor(...tint(verdict));
  doc.roundedRect(MARGIN, y - 16, width, 58, 8, 8, "F");
  doc.setFont("Lato", "bold");
  doc.setFontSize(30);
  doc.setTextColor(...INK);
  doc.text(String(result.scorecard.overall), MARGIN + 14, y + 20);
  doc.setFont("Lato", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...LABEL);
  doc.text("/100", MARGIN + 58, y + 20);
  doc.setFont("Lato", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...tone(verdict));
  doc.text(vLabel(verdict).toUpperCase(), MARGIN + 104, y + 18);
  doc.setFont("Lato", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...INK_2);
  doc.text(`${t("dossier.summary")} · ${result.id}`, MARGIN + 104, y + 32);
  y += 66;

  const paragraph = (text: string, size = 9.5, colour: RGB = INK) => {
    doc.setFont("Lato", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...colour);
    for (const line of doc.splitTextToSize(text, width) as string[]) {
      if (y > PAGE.height - 86) return;
      doc.text(line, MARGIN, y);
      y += size + 3.4;
    }
  };

  const summary = result.engine.intelligence?.summary?.trim();
  if (summary) {
    paragraph(summary, 9.5, INK_2);
    y += 8;
  }

  const binding = result.frameworks.filter((framework) => framework.binding);
  const findings = binding.flatMap((framework) => framework.findings);
  const blocking = findings
    .filter((finding) => finding.verdict === "fail")
    .sort((a, b) => {
      const rank = {
        critical: 5,
        high: 4,
        medium: 3,
        low: 2,
        info: 1,
      } as const;
      return rank[b.severity] - rank[a.severity];
    });

  doc.setFont("Lato", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text(`${t("pdf.blocking")} · ${blocking.length}`, MARGIN, y);
  y += 15;
  if (blocking.length === 0) {
    paragraph(t("pdf.noBlocking"), 9, INK_2);
  } else {
    for (const finding of blocking.slice(0, 7)) {
      if (y > PAGE.height - 96) break;
      doc.setFillColor(...SEVERITY_FILL[finding.severity]);
      doc.circle(MARGIN + 3, y - 3, 2.6, "F");
      doc.setFont("Lato", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      const title = `${finding.id} · ${finding.title}`;
      const lines = doc.splitTextToSize(title, width - 14) as string[];
      doc.text(lines[0] ?? title, MARGIN + 12, y);
      y += 11;
      doc.setFont("Lato", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...LABEL);
      doc.text(
        `${FRAMEWORK_SHORT[finding.framework]} · ${finding.article} · ${sLabel(finding.severity)}`,
        MARGIN + 12,
        y,
      );
      y += 12;
    }
    if (blocking.length > 7) {
      paragraph(
        `+${blocking.length - 7} ${t("section.findings").toLowerCase()}`,
        8,
        LABEL,
      );
    }
  }
  y += 6;

  if (y < PAGE.height - 110) {
    doc.setFont("Lato", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text(t("dossier.scope"), MARGIN, y);
    y += 14;
    paragraph(
      `${t("dossier.pagesRead")}: ${result.crawl.pages.length} · ${t("dossier.pagesDiscovered")}: ${coverageOf(result.crawl).discovered} · ${binding.length} ${t("section.frameworks").toLowerCase()}`,
      8.5,
      INK_2,
    );
  }

  doc.setFont("Lato", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...FAINT);
  const footer = (
    result.provider?.name?.trim()
      ? t("pdf.footer.brand").replace("{brand}", result.provider.name.trim())
      : t("pdf.footer")
  )
    .replace("{id}", result.id)
    .replace("{page}", "1")
    .replace("{pages}", "1");
  doc.text(footer, MARGIN, PAGE.height - 30);
  doc.text(
    verifyPageUrl(
      result.id,
      verifyPageBase(
        typeof location === "undefined" ? undefined : location.origin,
      ),
    ),
    MARGIN,
    PAGE.height - 20,
  );

  const blob = doc.output("blob") as Blob;
  return saveBlob(blob, `executive-summary-${result.id}.pdf`);
}
