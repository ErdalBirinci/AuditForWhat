/**
 * The invoice the console hands to a customer who has paid for an audit.
 *
 * Kept apart from the PDF builder and from the form for one reason: the money
 * is the part that must not be re-derived in two places. The screen's totals,
 * the paper's totals and the filename all come from `invoiceTotals`, so a
 * rounding rule can only be wrong once.
 *
 * Amounts are stored as the operator types them (units, not cents) because the
 * field is a text input; every derived figure is rounded to whole cents at the
 * point it is computed instead of being carried as a float and rounded on the
 * way out.
 */

export type Currency = "EUR" | "USD" | "GBP" | "TRY" | "CHF";

export const CURRENCIES: Currency[] = ["EUR", "USD", "GBP", "TRY", "CHF"];

/** The seller: printed as the issuer on every invoice. */
export interface Seller {
  name: string;
  address: string;
  email: string;
  phone: string;
  taxId: string;
  bank: string;
  iban: string;
  website: string;
}

/** The customer: whoever paid for the audit. */
export interface Buyer {
  name: string;
  address: string;
  email: string;
  taxId: string;
}

export interface InvoiceLine {
  /** Stable across edits so React keys and row removal do not shuffle. */
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface Invoice {
  number: string;
  /** ISO dates, because `<input type="date">` speaks ISO and nothing else. */
  issued: string;
  due: string;
  currency: Currency;
  /** Percent, e.g. 19 for 19%. Zero is a legitimate value (reverse charge). */
  vatRate: number;
  seller: Seller;
  buyer: Buyer;
  lines: InvoiceLine[];
  notes: string;
}

export interface InvoiceLineTotal {
  line: InvoiceLine;
  /** Quantity times unit price, rounded to cents. */
  net: number;
}

export interface InvoiceTotals {
  lines: InvoiceLineTotal[];
  subtotal: number;
  vat: number;
  total: number;
}

/** Round to whole cents, half away from zero — the rule an invoice reader
 *  expects, and the one `toFixed` on a float does not reliably give. */
export function cents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * The arithmetic on the page.
 *
 * VAT is charged on the rounded line totals rather than on the raw products:
 * a customer who adds the printed column up must reach the printed subtotal,
 * and a line whose rounding was deferred would not.
 */
export function invoiceTotals(invoice: Invoice): InvoiceTotals {
  const lines = invoice.lines.map((line) => ({
    line,
    net: cents(
      (Number.isFinite(line.quantity) ? line.quantity : 0) *
        (Number.isFinite(line.unitPrice) ? line.unitPrice : 0),
    ),
  }));
  const subtotal = cents(lines.reduce((sum, entry) => sum + entry.net, 0));
  const rate = Number.isFinite(invoice.vatRate) ? invoice.vatRate : 0;
  const vat = cents((subtotal * rate) / 100);
  return { lines, subtotal, vat, total: cents(subtotal + vat) };
}

/** Amounts carry their currency code rather than a glyph: the PDF's embedded
 *  Lato subset has no currency symbols, and a blank box where the money should
 *  be is worse than a code a reader can still read. */
export function formatMoney(
  amount: number,
  currency: Currency,
  locale: string,
): string {
  const value = cents(amount).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${value} ${currency}`;
}

/** A quantity of 2 should not print as "2.00" on a line, but 1.5 must not
 *  become "2" either. */
export function formatQuantity(quantity: number, locale: string): string {
  const value = Number.isFinite(quantity) ? quantity : 0;
  return Number.isInteger(value)
    ? value.toLocaleString(locale)
    : value.toLocaleString(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      });
}

/** Dates are read in the operator's locale, but written as ISO everywhere
 *  else: one format in the file, another on the paper. */
export function formatDate(iso: string, locale: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * The local calendar day as ISO.
 *
 * Not `toISOString().slice(0, 10)`: that answers in UTC, so an operator in
 * Berlin opening the desk at nine in the evening would be issued tomorrow's
 * date, and one adding 14 days to a date would sometimes get 13. An invoice
 * date is a calendar fact about the issuer's day, so it is read from the local
 * components and written down as they are.
 */
function isoOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function todayIso(now = new Date()): string {
  return isoOf(now);
}

export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  date.setDate(date.getDate() + days);
  return isoOf(date);
}

/**
 * Invoice numbers: a year and a running sequence.
 *
 * The sequence lives in the browser with the form, so it is a convenience and
 * not a ledger — the operator can type over it, and an invoice issued on
 * another machine will not advance this one. It exists so that the second
 * invoice in a row does not silently reuse the first one's number.
 */
export function invoiceNumberFor(sequence: number, year: string): string {
  const n = Math.max(1, Math.round(Number.isFinite(sequence) ? sequence : 1));
  return `SCA-${year}-${String(n).padStart(4, "0")}`;
}

/** Read the sequence back out of a number the operator may have edited. */
export function sequenceOf(number: string): number | null {
  const match = /(\d+)\s*$/.exec(number.trim());
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) ? value : null;
}

export function invoiceFileName(invoice: Invoice): string {
  const slug = invoice.number
    .trim()
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "invoice"}.pdf`;
}

/** What the form must have before a PDF is worth producing. Returned as flags
 *  rather than a message so the caller can phrase it in the reader's locale. */
export function missingFields(invoice: Invoice): {
  seller: boolean;
  buyer: boolean;
  lines: boolean;
} {
  return {
    seller: invoice.seller.name.trim().length === 0,
    buyer: invoice.buyer.name.trim().length === 0,
    lines: !invoice.lines.some(
      (line) => line.description.trim().length > 0 && line.unitPrice > 0,
    ),
  };
}

function newLineId(): string {
  // No crypto dependency: the id only has to be unique within one form.
  return `line-${Math.random().toString(36).slice(2, 9)}`;
}

export function blankLine(): InvoiceLine {
  return { id: newLineId(), description: "", quantity: 1, unitPrice: 0 };
}

export function blankSeller(): Seller {
  return {
    name: "",
    address: "",
    email: "",
    phone: "",
    taxId: "",
    bank: "",
    iban: "",
    website: "",
  };
}

export function blankBuyer(): Buyer {
  return { name: "", address: "", email: "", taxId: "" };
}

/**
 * A fresh invoice.
 *
 * `vatRate` defaults to 19 because the console is operated from Germany-facing
 * work, and it is an editable field, not a policy: a reverse-charge invoice is
 * one zero away.
 */
export function blankInvoice(sequence: number, now = new Date()): Invoice {
  const issued = todayIso(now);
  return {
    number: invoiceNumberFor(sequence, issued.slice(0, 4)),
    issued,
    due: addDaysIso(issued, 14),
    currency: "EUR",
    vatRate: 19,
    seller: blankSeller(),
    buyer: blankBuyer(),
    lines: [{ ...blankLine(), description: "" }],
    notes: "",
  };
}

export interface StoredInvoice {
  invoice: Invoice;
  sequence: number;
}

const STORAGE_KEY = "sa.invoice.v1";

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * What was typed last time, read back defensively.
 *
 * This is browser storage, not a database: it can hold a half-written object
 * from an older build, or something a person edited by hand. A field that does
 * not look like what it should falls back to the blank form instead of turning
 * the whole console into a white screen.
 */
export function parseStoredInvoice(raw: unknown): StoredInvoice | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const invoiceRaw = record.invoice;
  if (!invoiceRaw || typeof invoiceRaw !== "object") return null;
  const source = invoiceRaw as Record<string, unknown>;
  const sellerRaw = (source.seller ?? {}) as Record<string, unknown>;
  const buyerRaw = (source.buyer ?? {}) as Record<string, unknown>;
  const linesRaw = Array.isArray(source.lines) ? source.lines : [];
  const base = blankInvoice(num(record.sequence, 1));

  const currency = CURRENCIES.includes(source.currency as Currency)
    ? (source.currency as Currency)
    : base.currency;

  return {
    sequence: Math.max(1, Math.round(num(record.sequence, 1))),
    invoice: {
      number: str(source.number, base.number),
      issued: str(source.issued, base.issued),
      due: str(source.due, base.due),
      currency,
      vatRate: num(source.vatRate, base.vatRate),
      seller: {
        name: str(sellerRaw.name),
        address: str(sellerRaw.address),
        email: str(sellerRaw.email),
        phone: str(sellerRaw.phone),
        taxId: str(sellerRaw.taxId),
        bank: str(sellerRaw.bank),
        iban: str(sellerRaw.iban),
        website: str(sellerRaw.website),
      },
      buyer: {
        name: str(buyerRaw.name),
        address: str(buyerRaw.address),
        email: str(buyerRaw.email),
        taxId: str(buyerRaw.taxId),
      },
      lines: linesRaw.length
        ? linesRaw.map((entry) => {
            const line = (entry ?? {}) as Record<string, unknown>;
            return {
              id: str(line.id, newLineId()),
              description: str(line.description),
              quantity: num(line.quantity, 1),
              unitPrice: num(line.unitPrice, 0),
            };
          })
        : [blankLine()],
      notes: str(source.notes),
    },
  };
}

export function loadStoredInvoice(): StoredInvoice | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseStoredInvoice(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveStoredInvoice(state: StoredInvoice): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A full or blocked storage costs the operator their draft, not the invoice.
  }
}

export function clearStoredInvoice(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear */
  }
}
