import { COOKIE_PURPOSE_HINTS, TRACKER_VENDORS } from "./engine/trackers.js";

/**
 * The engine's classification tables, published as data.
 *
 * The rules that decide "this request is Meta Pixel, established in the US" are
 * the part of the engine a client argues with, and until now they were only
 * visible as prose in a report: a finding said the vendor was recognised, and
 * the reader had no way to see on what. Two readers want this back:
 *
 *   - a DPO reconciling our cookie table against their CMP's list needs the
 *     names and the purposes as rows, not as a screenshot;
 *   - a client's engineer wants to diff our table against their own allowlist
 *     in CI, which is a diff of two CSVs.
 *
 * So the tables are served read-only, unauthenticated and without any audit
 * content: they are the product's opinion about vendors, not about the customer.
 * An audit record is private; the table that read it is not.
 */

export interface TrackerVendorRow {
  vendor: string;
  purpose: string;
  category: string;
  /** Corporate establishment, not the edge node that served the request. */
  country: string | null;
  /** The host or path fragments that resolve a request to this vendor. */
  patterns: string[];
}

export interface CookieHintRow {
  /** A cookie name, or the fragment `classifyCookie` matches on. */
  name: string;
  purpose: string;
}

export function trackerKnowledge(): TrackerVendorRow[] {
  return TRACKER_VENDORS.map((vendor) => ({
    vendor: vendor.name,
    purpose: vendor.purpose,
    category: vendor.category,
    country: vendor.country,
    patterns: Array.isArray(vendor.match)
      ? [...vendor.match]
      : [String(vendor.match)],
  })).sort((a, b) => a.vendor.localeCompare(b.vendor));
}

export function cookieKnowledge(): CookieHintRow[] {
  return Object.entries(COOKIE_PURPOSE_HINTS)
    .map(([name, purpose]) => ({ name, purpose: String(purpose) }))
    .sort(
      (a, b) =>
        a.purpose.localeCompare(b.purpose) || a.name.localeCompare(b.name),
    );
}

/**
 * One CSV field.
 *
 * Quoted only when it has to be: an unquoted table is what a person reads to
 * check an entry by eye, and quoting every cell makes that harder. The
 * spreadsheet formula guard is a leading apostrophe, which is what Excel and
 * Sheets both strip on import — the tables are static today, but a pattern
 * added later could begin with `=` and change a cell into a formula.
 */
export function csvField(value: string | null | undefined): string {
  const text = value ?? "";
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) || guarded !== guarded.trim()
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
}

export function toCsv(header: string[], rows: (string | null)[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvField).join(","));
  // A trailing newline: the file is a table, and `wc -l` should agree with the
  // row count rather than with the row count minus one.
  return `${lines.join("\r\n")}\r\n`;
}

export const TRACKER_CSV_HEADER = [
  "vendor",
  "purpose",
  "category",
  "country",
  "patterns",
];

export const COOKIE_CSV_HEADER = ["name", "purpose"];

export function trackersCsv(): string {
  return toCsv(
    TRACKER_CSV_HEADER,
    trackerKnowledge().map((row) => [
      row.vendor,
      row.purpose,
      row.category,
      row.country,
      row.patterns.join(" | "),
    ]),
  );
}

export function cookiesCsv(): string {
  return toCsv(
    COOKIE_CSV_HEADER,
    cookieKnowledge().map((row) => [row.name, row.purpose]),
  );
}

/**
 * The index, for a client that wants to know the shape before the volume.
 *
 * Counted rather than truncated: a caller deciding whether to sync the table
 * needs the size, and the two CSVs are small enough (a few hundred rows) that
 * pagination would be ceremony.
 */
export function knowledgeIndex() {
  const trackers = trackerKnowledge();
  const cookies = cookieKnowledge();
  return {
    trackers: { count: trackers.length, items: trackers },
    cookies: { count: cookies.length, items: cookies },
    formats: {
      trackers: ["json", "csv"],
      cookies: ["json", "csv"],
    },
    note: "Read-only classification tables used by the engine. No audit content is served here.",
  };
}
