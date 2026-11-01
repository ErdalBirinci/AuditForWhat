import type { CrawlCoverage, CrawlPage, CrawlTemplate } from "../types.js";

/**
 * How much of a site the crawl actually read, stated as a number.
 *
 * A crawl stops at a page budget and a depth ceiling, and a report that names
 * twenty-five pages without saying how many it chose between reads as though
 * twenty-five were the site. The distinction matters most where it is easiest
 * to lose: a fixed header defect is a template's, a missing notice is the
 * site's, and a broken alt attribute on one article says nothing about the
 * other four hundred.
 *
 * The denominator is what the crawl discovered — links it saw but did not
 * follow, sitemap entries, and what it read. When a site publishes no links at
 * all the two numbers coincide and the ratio is 1, which is honest: nothing was
 * left behind that the audit knew about.
 *
 * Templates are a reading aid, not a clustering model. A path segment that is a
 * number, a UUID or a long identifier carrying digits becomes a marker; the
 * rest is kept verbatim so `/account/settings` and `/account/security` stay two
 * templates. Over-clustering would make a coverage figure look better than it
 * is, which is the one direction this number must never move.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID = /^[0-9a-f]{16,}$/i;
const DIGITS = /^\d+$/;
/** A slug long enough that a digit in it is an identifier rather than a word. */
const LONG_WITH_DIGITS = /^.{20,}$/;

function shapeSegment(segment: string): string {
  const lower = segment.toLowerCase();
  if (DIGITS.test(lower)) return ":n";
  if (UUID.test(lower) || HEX_ID.test(lower)) return ":id";
  if (LONG_WITH_DIGITS.test(lower) && /\d/.test(lower)) return ":slug";
  return lower;
}

/** The shape of one URL's path, with its identifiers replaced by markers. */
export function templateOf(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url.split(/[?#]/)[0] ?? url;
  }
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return "/";
  const shaped = segments.map(shapeSegment);
  const head = `/${shaped.slice(0, 4).join("/")}`;
  return segments.length > 4 ? `${head}/…` : head;
}

/** Group the pages a crawl read, and count what it left. */
export function buildCoverage(
  pages: readonly CrawlPage[],
  discovered: number,
): CrawlCoverage {
  const read = pages.filter((page) => page.status > 0 && page.status < 400);
  const grouped = new Map<
    string,
    { pattern: string; sampled: number; depths: Set<number>; example: string }
  >();

  for (const page of read) {
    const pattern = templateOf(page.url);
    const held = grouped.get(pattern);
    if (held) {
      held.sampled++;
      held.depths.add(page.depth);
      continue;
    }
    grouped.set(pattern, {
      pattern,
      sampled: 1,
      depths: new Set([page.depth]),
      example: page.url,
    });
  }

  const templates: CrawlTemplate[] = [...grouped.values()]
    .map((template) => ({
      pattern: template.pattern,
      sampled: template.sampled,
      depths: [...template.depths].sort((a, b) => a - b),
      example: template.example,
    }))
    .sort(
      (a, b) => b.sampled - a.sampled || a.pattern.localeCompare(b.pattern),
    );

  const sampled = read.length;
  const known = Math.max(discovered, sampled);
  const ratio = known > 0 ? Math.round((sampled / known) * 100) / 100 : 1;

  return {
    discovered: known,
    sampled,
    ratio,
    templates,
    thin: templates.filter((t) => t.sampled === 1).map((t) => t.pattern),
  };
}
