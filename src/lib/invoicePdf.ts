import type { Invoice } from "./invoice";
import {
  formatDate,
  formatMoney,
  formatQuantity,
  invoiceFileName,
  invoiceTotals,
} from "./invoice";
import { LATO_BOLD, LATO_REGULAR } from "./pdfFont";
import { translate, type Locale } from "../i18n";
import { saveBlob, type SaveOutcome } from "./pdf";

type RGB = [number, number, number];

const PAGE = { width: 595.28, height: 841.89 }; // A4 at 72dpi
const M = 48;
const RIGHT = PAGE.width - M;
const CONTENT = RIGHT - M;

/* One accent, one ink, and a paper grey — the same restraint the dossier
   uses. An invoice is a document a finance department files, not a place to
   show a palette. */
const BAND: RGB = [20, 22, 26];
const ACCENT: RGB = [0, 167, 106];
const INK: RGB = [24, 25, 28];
const MUTED: RGB = [88, 90, 95];
const LABEL: RGB = [132, 134, 140];
const HAIRLINE: RGB = [228, 229, 234];
const WASH: RGB = [246, 247, 249];
const ON_BAND: RGB = [176, 180, 189];

const COL = {
  description: M + 10,
  quantity: 372,
  unit: 460,
  amount: RIGHT - 10,
};

/**
 * The invoice a customer receives.
 *
 * Designed as a document rather than a screen print: a dark letterhead band
 * carrying the seller's wordmark, the invoice number repeated on the right so a
 * filed page still identifies itself, one accent rule as the only colour, party
 * blocks in two columns, a ruled line-item table with tabular money, and the
 * total stated once, loudly. Everything else is grey.
 *
 * The embedded Lato subset has no currency symbols, so amounts carry their ISO
 * code — `1 240,00 EUR` — instead of a euro sign that would print as a blank
 * box. That is a constraint of the typeface, not a style choice, and it is
 * stated here so nobody "fixes" it later into an unprintable glyph.
 */
export async function buildInvoicePdf(
  invoice: Invoice,
  localeLabel = "en",
): Promise<{ blob: Blob; filename: string }> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });

  doc.addFileToVFS("Lato-Regular.ttf", LATO_REGULAR);
  doc.addFont("Lato-Regular.ttf", "Lato", "normal");
  doc.addFileToVFS("Lato-Bold.ttf", LATO_BOLD);
  doc.addFont("Lato-Bold.ttf", "Lato", "bold");
  doc.setFont("Lato", "normal");

  const KNOWN: readonly string[] = ["en", "tr", "de", "fr"];
  const locale: Locale = KNOWN.includes(localeLabel)
    ? (localeLabel as Locale)
    : "en";
  const t = (key: string) => translate(locale, key);

  doc.setProperties({
    title: `${t("invoice.documentTitle")} ${invoice.number}`,
    subject: invoice.buyer.name,
    author: invoice.seller.name,
    creator: "Codeforwhat Sovereign Auditor",
  });

  type TextOptions = {
    size?: number;
    bold?: boolean;
    color?: RGB;
    align?: "left" | "right";
    spacing?: number;
  };

  const text = (
    value: string,
    x: number,
    y: number,
    options: TextOptions = {},
  ): number => {
    const {
      size = 9.5,
      bold = false,
      color = INK,
      align = "left",
      spacing = 0,
    } = options;
    doc.setFont("Lato", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.setCharSpace(spacing);
    doc.text(value, x, y, { align });
    doc.setCharSpace(0);
    return size;
  };

  /** Micro-label: the small uppercase caption above a block. */
  const label = (
    value: string,
    x: number,
    y: number,
    align: "left" | "right" = "left",
  ) =>
    text(value.toLocaleUpperCase(locale), x, y, {
      size: 7.5,
      bold: true,
      color: LABEL,
      align,
      spacing: 0.9,
    });

  // ------------------------------------------------------------- letterhead
  doc.setFillColor(BAND[0], BAND[1], BAND[2]);
  doc.rect(0, 0, PAGE.width, 118, "F");
  doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
  doc.rect(0, 118, PAGE.width, 3, "F");

  const sellerName = invoice.seller.name.trim() || t("invoice.sellerFallback");
  const nameLines = (doc.splitTextToSize(sellerName, 300) as string[]).slice(
    0,
    2,
  );
  nameLines.forEach((line, index) => {
    text(line, M, 44 + index * 20, {
      size: 17,
      bold: true,
      color: [255, 255, 255],
    });
  });

  // The contact line under the wordmark: what a clerk needs to reach the
  // issuer, in the smallest type that still prints.
  const contact = [
    invoice.seller.email,
    invoice.seller.phone,
    invoice.seller.website,
  ]
    .map((value) => value.trim())
    .filter(Boolean)
    .join("  ·  ");
  if (contact) {
    text(contact, M, 46 + nameLines.length * 20, {
      size: 8.5,
      color: ON_BAND,
    });
  }

  text(t("invoice.documentTitle").toLocaleUpperCase(locale), RIGHT, 52, {
    size: 21,
    bold: true,
    color: [255, 255, 255],
    align: "right",
    spacing: 2.2,
  });
  text(invoice.number, RIGHT, 72, {
    size: 9.5,
    color: ON_BAND,
    align: "right",
    spacing: 0.4,
  });

  // ------------------------------------------------------------ party blocks
  let y = 156;
  label(t("invoice.billTo"), M, y);
  label(t("invoice.details"), 330, y);

  let leftY = y + 18;
  const buyerName = invoice.buyer.name.trim() || "—";
  const buyerNameLines = doc.splitTextToSize(buyerName, 250) as string[];
  buyerNameLines.slice(0, 2).forEach((line) => {
    text(line, M, leftY, { size: 11.5, bold: true });
    leftY += 15;
  });
  const buyerAddress = invoice.buyer.address.trim();
  if (buyerAddress) {
    for (const line of doc.splitTextToSize(buyerAddress, 250) as string[]) {
      text(line, M, leftY, { size: 9.5, color: MUTED });
      leftY += 12.5;
    }
  }
  if (invoice.buyer.email.trim()) {
    text(invoice.buyer.email.trim(), M, leftY, { size: 9.5, color: MUTED });
    leftY += 12.5;
  }
  if (invoice.buyer.taxId.trim()) {
    text(`${t("invoice.taxId")} ${invoice.buyer.taxId.trim()}`, M, leftY, {
      size: 9,
      color: MUTED,
    });
    leftY += 12.5;
  }

  // The three facts a clerk looks for first, right-aligned in the second
  // column so the eye can find them without reading the block.
  let rightY = y + 18;
  const details: [string, string][] = [
    [t("invoice.number"), invoice.number],
    [t("invoice.issued"), formatDate(invoice.issued, locale)],
    [t("invoice.due"), formatDate(invoice.due, locale)],
  ];
  for (const [key, value] of details) {
    text(key, 330, rightY, { size: 9, color: MUTED });
    text(value, RIGHT, rightY, { size: 9.5, bold: true, align: "right" });
    rightY += 15;
  }

  // ---------------------------------------------------------------- items
  y = Math.max(leftY, rightY) + 26;

  const totals = invoiceTotals(invoice);
  const drawTableHead = (at: number) => {
    doc.setFillColor(WASH[0], WASH[1], WASH[2]);
    doc.rect(M, at, CONTENT, 22, "F");
    label(t("invoice.itemDescription"), COL.description, at + 14.5);
    label(t("invoice.itemQuantity"), COL.quantity, at + 14.5, "right");
    label(t("invoice.unitPrice"), COL.unit, at + 14.5, "right");
    label(t("invoice.amount"), COL.amount, at + 14.5, "right");
  };

  drawTableHead(y);
  y += 22;

  const rows = totals.lines;
  const footer = t("invoice.footer");
  for (const [index, entry] of rows.entries()) {
    const description =
      entry.line.description.trim() || t("invoice.itemDescription");
    // Narrower than the column: a wrapped first line that ends a millimetre
    // from the QTY column reads as one run-on number.
    const lines = doc.splitTextToSize(description, 248) as string[];
    const rowHeight = Math.max(26, lines.length * 11.5 + 13);

    // A table that runs off the page continues on the next one with its head
    // repeated: an unlabelled column of numbers is not an invoice.
    if (y + rowHeight > PAGE.height - 210) {
      doc.addPage();
      y = 72;
      drawTableHead(y);
      y += 22;
    }

    // A zebra wash every other row, kept very light so the hairlines still do
    // the separating and the money stays the darkest thing in the column.
    if (index % 2 === 1) {
      doc.setFillColor(250, 250, 251);
      doc.rect(M, y, CONTENT, rowHeight, "F");
    }

    let lineY = y + 15;
    for (const line of lines) {
      text(line, COL.description, lineY, { size: 9.5 });
      lineY += 11.5;
    }

    text(formatQuantity(entry.line.quantity, locale), COL.quantity, y + 15, {
      size: 9.5,
      color: MUTED,
      align: "right",
    });
    text(
      formatMoney(entry.line.unitPrice, invoice.currency, locale),
      COL.unit,
      y + 15,
      { size: 9.5, color: MUTED, align: "right" },
    );
    text(formatMoney(entry.net, invoice.currency, locale), COL.amount, y + 15, {
      size: 9.5,
      bold: true,
      align: "right",
    });

    y += rowHeight;
    doc.setDrawColor(HAIRLINE[0], HAIRLINE[1], HAIRLINE[2]);
    doc.setLineWidth(0.6);
    doc.line(M, y, RIGHT, y);
  }

  // --------------------------------------------------------------- totals
  y += 14;
  const totalLabelX = 330;
  const row = (key: string, value: string, bold = false) => {
    text(key, totalLabelX, y, { size: 9.5, color: MUTED });
    text(value, RIGHT, y, { size: bold ? 10 : 9.5, bold, align: "right" });
    y += 16;
  };

  row(
    t("invoice.subtotal"),
    formatMoney(totals.subtotal, invoice.currency, locale),
  );
  row(
    `${t("invoice.vat")} · ${formatQuantity(invoice.vatRate, locale)}%`,
    formatMoney(totals.vat, invoice.currency, locale),
  );

  y += 2;
  doc.setDrawColor(INK[0], INK[1], INK[2]);
  doc.setLineWidth(1);
  doc.line(totalLabelX, y, RIGHT, y);
  y += 18;

  text(t("invoice.total"), totalLabelX, y, { size: 10, bold: true });
  text(formatMoney(totals.total, invoice.currency, locale), RIGHT, y, {
    size: 14,
    bold: true,
    align: "right",
  });

  // The accent appears exactly once on the body of the page: under the number
  // the reader is meant to take away.
  doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
  doc.rect(totalLabelX, y + 7, RIGHT - totalLabelX, 2, "F");

  // ------------------------------------------------------- payment & notes
  y += 34;
  const paymentRows: [string, string][] = [
    [t("invoice.sellerBank"), invoice.seller.bank],
    [t("invoice.sellerIban"), invoice.seller.iban],
    [t("invoice.taxId"), invoice.seller.taxId],
    [t("invoice.sellerEmail"), invoice.seller.email],
  ];
  const payment = paymentRows
    .map(([key, value]) => [key, value.trim()] as [string, string])
    .filter(([, value]) => value.length > 0);

  if (payment.length) {
    label(t("invoice.payment"), M, y);
    const payY = y + 16;
    const columnWidth = CONTENT / 2;
    payment.forEach(([key, value], index) => {
      const column = index % 2;
      const line = Math.floor(index / 2);
      const x = M + column * columnWidth;
      const baseline = payY + line * 26;
      text(key, x, baseline, { size: 8, color: LABEL });
      const wrapped = doc.splitTextToSize(value, columnWidth - 20) as string[];
      text(wrapped[0] ?? value, x, baseline + 11, { size: 9.5 });
    });
    y = payY + Math.ceil(payment.length / 2) * 26;
  }

  if (invoice.notes.trim()) {
    y += 12;
    label(t("invoice.notes"), M, y);
    let noteY = y + 15;
    for (const line of doc.splitTextToSize(
      invoice.notes.trim(),
      CONTENT,
    ) as string[]) {
      text(line, M, noteY, { size: 9, color: MUTED });
      noteY += 12;
    }
    y = noteY;
  }

  // ----------------------------------------------------------------- footer
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(HAIRLINE[0], HAIRLINE[1], HAIRLINE[2]);
    doc.setLineWidth(0.8);
    doc.line(M, PAGE.height - 62, RIGHT, PAGE.height - 62);
    text(`${invoice.number}  ·  ${footer}`, M, PAGE.height - 46, {
      size: 7.5,
      color: LABEL,
    });
    text(`${page} / ${pages}`, RIGHT, PAGE.height - 46, {
      size: 7.5,
      color: LABEL,
      align: "right",
    });
  }

  return {
    blob: doc.output("blob"),
    filename: invoiceFileName(invoice),
  };
}

/** Build and hand the invoice to the operator, reporting what became of it. */
export async function exportInvoice(
  invoice: Invoice,
  localeLabel = "en",
): Promise<SaveOutcome> {
  const { blob, filename } = await buildInvoicePdf(invoice, localeLabel);
  return saveBlob(blob, filename);
}
